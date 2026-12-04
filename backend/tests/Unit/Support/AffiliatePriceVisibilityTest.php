<?php

namespace Tests\Unit\Support;

use App\Support\AffiliatePriceVisibility;
use Carbon\CarbonImmutable;
use Illuminate\Support\Carbon;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

class AffiliatePriceVisibilityTest extends TestCase
{
    /** Today for every case below: 7 days back is 2026-11-28, 1 day ahead is 2026-12-06. */
    private const TODAY = '2026-12-05 12:00:00';

    protected function setUp(): void
    {
        parent::setUp();
        Carbon::setTestNow(self::TODAY);
    }

    protected function tearDown(): void
    {
        Carbon::setTestNow();

        parent::tearDown();
    }

    public static function amazonItems(): array
    {
        return [
            'amazon slug' => ['amazon', null],
            'amazon slug in another case' => ['Amazon', 'https://www.chewy.com/dp/1'],
            'amazon regional slug' => ['amazon-uk', null],
            'amazon.com link on another retailer' => ['chewy', 'https://www.amazon.com/dp/B0EXAMPLE01'],
            'amazon.co.uk link' => ['', 'https://www.amazon.co.uk/dp/B0EXAMPLE01'],
            'amzn.to short link' => ['petsmart', 'https://amzn.to/3AbCdEf'],
            'a.co short link' => ['chewy', 'https://a.co/d/abc'],
        ];
    }

    #[DataProvider('amazonItems')]
    public function test_an_amazon_price_is_never_shown_even_with_a_fresh_date(?string $slug, ?string $url): void
    {
        $this->assertFalse(AffiliatePriceVisibility::shownToVisitors($slug, $url, '2026-12-05'));
        $this->assertFalse(AffiliatePriceVisibility::shownToVisitors($slug, $url, CarbonImmutable::now()));
    }

    public function test_a_price_of_another_retailer_is_shown_with_a_fresh_date(): void
    {
        $this->assertTrue(AffiliatePriceVisibility::shownToVisitors('chewy', 'https://www.chewy.com/dp/1', '2026-12-05'));
        $this->assertTrue(AffiliatePriceVisibility::shownToVisitors('petsmart', null, '2026-12-04T10:00:00Z'));
        $this->assertTrue(AffiliatePriceVisibility::shownToVisitors('chewy', null, new \DateTimeImmutable('2026-12-04')));
    }

    public function test_a_price_is_shown_for_the_seven_days_before_today_and_not_for_eight(): void
    {
        $this->assertTrue(AffiliatePriceVisibility::shownToVisitors('chewy', null, '2026-11-28'));
        $this->assertFalse(AffiliatePriceVisibility::shownToVisitors('chewy', null, '2026-11-27'));
        $this->assertFalse(AffiliatePriceVisibility::shownToVisitors('chewy', null, '2026-11-14T10:00:00Z'));
    }

    public function test_a_date_one_day_ahead_is_allowed_for_a_time_zone_and_two_days_ahead_is_not(): void
    {
        $this->assertTrue(AffiliatePriceVisibility::shownToVisitors('chewy', null, '2026-12-06'));
        $this->assertFalse(AffiliatePriceVisibility::shownToVisitors('chewy', null, '2026-12-07'));
        $this->assertFalse(AffiliatePriceVisibility::shownToVisitors('chewy', null, '2026-12-07T00:00:00Z'));
    }

    public static function missingDates(): array
    {
        return [
            'none' => [null],
            'empty' => [''],
            'spaces' => ['   '],
            'words' => ['yesterday'],
            'impossible day' => ['2026-13-45'],
            'not a date' => ['not-a-date'],
            'a number' => [20261205],
            'an array' => [['2026-12-05']],
        ];
    }

    #[DataProvider('missingDates')]
    public function test_a_price_with_no_valid_checked_date_is_never_shown(mixed $date): void
    {
        $this->assertFalse(AffiliatePriceVisibility::shownToVisitors('chewy', 'https://www.chewy.com/dp/1', $date));
    }

    public function test_a_price_with_no_retailer_and_no_link_is_shown_with_a_fresh_date_because_nothing_says_amazon(): void
    {
        $this->assertTrue(AffiliatePriceVisibility::shownToVisitors(null, null, '2026-12-05'));
        $this->assertFalse(AffiliatePriceVisibility::shownToVisitors(null, 'https://amzn.to/x', '2026-12-05'));
    }
}
