<?php

use Illuminate\Database\Migrations\Migration;
use Lunar\FieldTypes\Text;
use Lunar\Models\Attribute;
use Lunar\Models\AttributeGroup;
use Lunar\Models\ProductType;

// The day the first store of a Pick was last seen out of stock (YYYY-MM-DD, empty when not marked). Stored as a plain
// text attribute like the other Pick fields, so the admin product form shows it through the same list of attributes.
return new class extends Migration
{
    private const ATTRIBUTES = [
        'out_of_stock_date' => ['Out of stock date', 'Day the first store was last seen out of stock, as YYYY-MM-DD. Empty when it is not marked. The website shows it for 7 days.'],
    ];

    public function up(): void
    {
        $detailsGroup = AttributeGroup::where('attributable_type', 'product')->first();

        if (! $detailsGroup) {
            return;
        }

        $position = (int) Attribute::where('attribute_type', 'product')->max('position');
        $ids = [];

        foreach (self::ATTRIBUTES as $handle => [$name, $description]) {
            $attribute = Attribute::where('attribute_type', 'product')->where('handle', $handle)->first();

            $ids[] = ($attribute ?? Attribute::create([
                'attribute_type' => 'product',
                'attribute_group_id' => $detailsGroup->id,
                'position' => ++$position,
                'name' => ['en' => $name],
                'description' => $description,
                'handle' => $handle,
                'section' => null,
                'type' => Text::class,
                'required' => false,
                'default_value' => null,
                'configuration' => ['richtext' => false],
                'system' => false,
                'validation_rules' => null,
                'filterable' => false,
                'searchable' => false,
            ]))->id;
        }

        ProductType::all()->each(
            fn (ProductType $type) => $type->mappedAttributes()->syncWithoutDetaching($ids),
        );
    }

    public function down(): void
    {
        $attributes = Attribute::where('attribute_type', 'product')
            ->whereIn('handle', array_keys(self::ATTRIBUTES));

        // The product-type pivot references these attributes, so unmap them before deleting.
        $ids = $attributes->pluck('id')->all();
        ProductType::all()->each(fn (ProductType $type) => $type->mappedAttributes()->detach($ids));

        $attributes->delete();
    }
};
