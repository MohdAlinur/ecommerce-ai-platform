import os
import django
from django.db import connection
from django.core.cache import cache
from django.core.management import call_command

os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'core.settings')
django.setup()

from api.models import SupportKnowledgeBase, AIChatCacheEntry
from api.ai_services import DEFAULT_SUPPORT_GUIDES, ensure_catalog_sanity_once

SQL_STATEMENTS = [
    """
    CREATE TABLE IF NOT EXISTS api_supportknowledgebase (
        id BIGSERIAL PRIMARY KEY,
        topic_slug VARCHAR(100) NOT NULL UNIQUE,
        title VARCHAR(200) NOT NULL,
        keywords TEXT NOT NULL,
        response_markdown TEXT NOT NULL,
        is_active BOOLEAN NOT NULL DEFAULT TRUE,
        hit_count INTEGER NOT NULL DEFAULT 0,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    """,
    """
    CREATE TABLE IF NOT EXISTS api_aichatcacheentry (
        id BIGSERIAL PRIMARY KEY,
        cache_key VARCHAR(64) NOT NULL UNIQUE,
        question VARCHAR(500) NOT NULL,
        reply_markdown TEXT NOT NULL,
        hit_count INTEGER NOT NULL DEFAULT 1,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    """
]


def main():
    print("1. Ensuring SupportKnowledgeBase & AIChatCacheEntry tables exist in PostgreSQL...")
    with connection.cursor() as cursor:
        for sql in SQL_STATEMENTS:
            cursor.execute(sql)

    print("2. Synchronizing Django migrations...")
    call_command('makemigrations', 'api')
    call_command('migrate', 'api', fake=True)
    call_command('migrate')

    print("3. Force-syncing expanded Customer Service FAQ Guides & keywords...")
    for item in DEFAULT_SUPPORT_GUIDES:
        SupportKnowledgeBase.objects.update_or_create(
            topic_slug=item["topic_slug"],
            defaults={
                "title": item["title"],
                "keywords": item["keywords"],
                "response_markdown": item["response_markdown"],
                "is_active": True,
            }
        )

    print("4. Wiping stale AI cache entries and healing product catalog categories & specs...")
    AIChatCacheEntry.objects.all().delete()
    cache.clear()
    ensure_catalog_sanity_once()

    print("SUCCESS! All database tables, Customer Service FAQs, and product catalog specs are 100% healed!")


if __name__ == '__main__':
    main()