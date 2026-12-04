<?php

namespace Tests\Unit\Support;

use App\Support\AffiliatePriceVisibility;
use App\Support\AmazonAssociates;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

class AmazonAssociatesTest extends TestCase
{
    public static function tagCases(): array
    {
        return [
            'adds the tag to an amazon.com product link' => ['https://www.amazon.com/dp/B0ABC', 'https://www.amazon.com/dp/B0ABC?tag=petposture-20'],
            'keeps other parameters and the fragment' => ['https://www.amazon.com/dp/B0ABC?th=1#reviews', 'https://www.amazon.com/dp/B0ABC?th=1&tag=petposture-20#reviews'],
            'replaces an existing tag, whatever its case' => ['https://amazon.com/dp/B0?Tag=other-21&psc=1', 'https://amazon.com/dp/B0?psc=1&tag=petposture-20'],
            'a bare subdomain is still amazon.com' => ['https://smile.amazon.com/dp/B0', 'https://smile.amazon.com/dp/B0?tag=petposture-20'],
            'a lookalike domain is left alone' => ['https://amazon.com.example.net/dp/B0', 'https://amazon.com.example.net/dp/B0'],
            'a lookalike name is left alone' => ['https://notamazon.com/dp/B0', 'https://notamazon.com/dp/B0'],
            'another Amazon store is left alone' => ['https://www.amazon.co.uk/dp/B0', 'https://www.amazon.co.uk/dp/B0'],
            'a user name that looks like Amazon is left alone' => ['https://www.amazon.com@evil.example/dp/B0', 'https://www.amazon.com@evil.example/dp/B0'],
            'a store that is not Amazon is left alone' => ['https://www.chewy.com/dp/123', 'https://www.chewy.com/dp/123'],
        ];
    }

    #[DataProvider('tagCases')]
    public function test_the_tag_is_put_on_amazon_com_links_only(string $url, string $expected): void
    {
        $this->assertSame($expected, AmazonAssociates::tagged($url, 'petposture-20'));
    }

    public function test_an_empty_tag_leaves_every_link_as_it_was(): void
    {
        $this->assertSame('https://www.amazon.com/dp/B0?tag=old-20', AmazonAssociates::tagged('https://www.amazon.com/dp/B0?tag=old-20', null));
        $this->assertSame('https://www.amazon.com/dp/B0', AmazonAssociates::tagged('https://www.amazon.com/dp/B0', ''));
    }

    public static function validTags(): array
    {
        return [['petposture-20'], ['my-store-99'], ['abc12-00'], ['A-01']];
    }

    #[DataProvider('validTags')]
    public function test_a_valid_tag_is_letters_digits_hyphens_and_ends_in_two_digits(string $tag): void
    {
        $this->assertTrue(AmazonAssociates::isValidTag($tag));
    }

    public static function invalidTags(): array
    {
        return [['petposture'], ['petposture-2'], ['petposture-202'], ['pet_posture-20'], ['-20'], ['pet posture-20'], ['petposture-20 '], ['petposture-2a'], ['pet.posture-20'], ['tag=x-20']];
    }

    #[DataProvider('invalidTags')]
    public function test_any_other_tag_is_refused(string $tag): void
    {
        $this->assertFalse(AmazonAssociates::isValidTag($tag));
    }

    public function test_an_amazon_store_is_recognised_by_its_link_and_a_lookalike_is_not_one(): void
    {
        $this->assertTrue(AmazonAssociates::isAmazonUrl('https://www.amazon.co.uk/dp/1'));
        $this->assertFalse(AmazonAssociates::isAmazonUrl('https://amazon.com.example.net/dp/1'));
        $this->assertFalse(AmazonAssociates::isAmazonUrl(null));
    }

    public function test_no_affiliate_price_or_rating_is_shown_to_visitors_for_any_retailer(): void
    {
        $this->assertFalse(AffiliatePriceVisibility::shownToVisitors('chewy', 'https://www.chewy.com/dp/1'));
        $this->assertFalse(AffiliatePriceVisibility::shownToVisitors('amazon', 'https://www.amazon.com/dp/1'));
        $this->assertFalse(AffiliatePriceVisibility::shownToVisitors('petsmart', null));
        $this->assertFalse(AffiliatePriceVisibility::shownToVisitors());
    }
}
