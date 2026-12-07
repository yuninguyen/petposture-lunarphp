<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

// Instagram carousels prepared in the admin and posted by hand (Phase 1). The schema already holds what Phase 2
// (API publishing) needs, so it needs no migration for these fields. All datetimes are UTC `dateTime` columns.
//
// `status` and `post_type` are plain strings backed by PHP enums, not DB ENUMs.
return new class extends Migration
{
    public function up(): void
    {
        // A previous run that failed midway leaves tables behind (MySQL DDL is not transactional).
        Schema::dropIfExists('instagram_publishing_attempts');
        Schema::dropIfExists('instagram_publishing');
        Schema::dropIfExists('instagram_images');
        Schema::dropIfExists('instagram_posts');

        Schema::create('instagram_posts', function (Blueprint $table) {
            $table->id();
            $table->string('title', 255);
            $table->text('caption')->nullable();
            $table->foreignId('blog_post_id')->nullable()->constrained('posts')->nullOnDelete();
            $table->string('status', 16)->default('draft');
            $table->string('post_type', 32)->default('carousel');
            $table->dateTime('scheduled_at')->nullable();
            $table->dateTime('published_at')->nullable();
            // Canonical https://www.instagram.com/p|reel/{shortcode}/ . Unique, NULLs allowed; soft-deleted rows keep theirs.
            $table->string('permalink', 255)->nullable()->unique();
            $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->foreignId('updated_by')->nullable()->constrained('users')->nullOnDelete();
            $table->softDeletes();
            $table->timestamps();

            $table->index(['status', 'scheduled_at']);
        });

        Schema::create('instagram_images', function (Blueprint $table) {
            $table->id();
            $table->foreignId('instagram_post_id')->constrained('instagram_posts')->cascadeOnDelete();
            $table->string('original_path');
            $table->string('derivative_path')->nullable();
            $table->unsignedInteger('width');
            $table->unsignedInteger('height');
            $table->unsignedInteger('api_width')->nullable();
            $table->unsignedInteger('api_height')->nullable();
            $table->string('mime', 64);
            $table->unsignedInteger('file_size');
            $table->unsignedSmallInteger('sort_order')->default(0);
            $table->text('alt_text')->nullable();
            $table->string('ig_container_id', 64)->nullable();
            $table->softDeletes();
            $table->timestamps();

            $table->index(['instagram_post_id', 'sort_order']);
        });

        // One row per post, created only when Phase 2 publishing is attempted.
        Schema::create('instagram_publishing', function (Blueprint $table) {
            $table->id();
            $table->foreignId('instagram_post_id')->unique()->constrained('instagram_posts')->cascadeOnDelete();
            // Plain nullable column: there is no accounts table in Phase 1.
            $table->unsignedBigInteger('instagram_account_id')->nullable();
            $table->string('ig_user_id', 64)->nullable();
            $table->string('ig_creation_id', 64)->nullable();
            $table->string('ig_media_id', 64)->nullable();
            $table->string('posting_method', 16)->default('manual');
            $table->string('fbtrace_id', 64)->nullable();
            $table->timestamps();
        });

        Schema::create('instagram_publishing_attempts', function (Blueprint $table) {
            $table->id();
            $table->foreignId('instagram_post_id')->constrained('instagram_posts')->cascadeOnDelete();
            $table->unsignedInteger('attempt_number');
            $table->string('status', 16);
            $table->dateTime('attempted_at')->nullable();
            $table->string('error_code', 32)->nullable();
            $table->string('error_subcode', 32)->nullable();
            $table->text('error_message')->nullable();
            $table->timestamps();

            $table->unique(['instagram_post_id', 'attempt_number'], 'ig_attempts_post_attempt_unique');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('instagram_publishing_attempts');
        Schema::dropIfExists('instagram_publishing');
        Schema::dropIfExists('instagram_images');
        Schema::dropIfExists('instagram_posts');
    }
};
