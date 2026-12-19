from django.contrib import admin
from .models import (
    AIChatCacheEntry,
    Banner,
    Category,
    CustomerProfile,
    DiscountCode,
    Order,
    OrderItem,
    Product,
    Review,
    SupportKnowledgeBase,
)


class OrderItemInline(admin.TabularInline):
    model = OrderItem
    extra = 0
    readonly_fields = ('product_name_snapshot', 'selected_variants', 'quantity', 'price')


@admin.register(Order)
class OrderAdmin(admin.ModelAdmin):
    list_display = ('id', 'customer_name', 'customer_email', 'total_amount', 'payment_method', 'payment_status', 'status', 'created_at')
    list_filter = ('status', 'payment_status', 'payment_method', 'created_at')
    search_fields = ('customer_name', 'customer_email', 'phone', 'transaction_id')
    inlines = [OrderItemInline]


@admin.register(Product)
class ProductAdmin(admin.ModelAdmin):
    list_display = ('id', 'name', 'category', 'brand', 'cash_discount_price', 'stock', 'is_featured')
    list_filter = ('category', 'brand', 'is_featured')
    search_fields = ('name', 'brand', 'product_code')


@admin.register(Category)
class CategoryAdmin(admin.ModelAdmin):
    list_display = ('id', 'name', 'slug')
    prepopulated_fields = {'slug': ('name',)}


@admin.register(Review)
class ReviewAdmin(admin.ModelAdmin):
    list_display = ('id', 'product', 'user_name', 'rating', 'is_approved', 'created_at')
    list_filter = ('is_approved', 'rating')


@admin.register(CustomerProfile)
class CustomerProfileAdmin(admin.ModelAdmin):
    list_display = ('user', 'phone_number', 'city', 'country')


@admin.register(DiscountCode)
class DiscountCodeAdmin(admin.ModelAdmin):
    list_display = ('code', 'discount_percent', 'is_active', 'times_used', 'usage_limit')


@admin.register(Banner)
class BannerAdmin(admin.ModelAdmin):
    list_display = ('id', 'title', 'is_active', 'created_at')
    list_filter = ('is_active', 'created_at')
    search_fields = ('title',)


@admin.register(SupportKnowledgeBase)
class SupportKnowledgeBaseAdmin(admin.ModelAdmin):
    list_display = ('id', 'title', 'topic_slug', 'is_active', 'hit_count', 'updated_at')
    list_filter = ('is_active',)
    search_fields = ('title', 'topic_slug', 'keywords')


@admin.register(AIChatCacheEntry)
class AIChatCacheEntryAdmin(admin.ModelAdmin):
    list_display = ('id', 'question', 'hit_count', 'updated_at')
    search_fields = ('question', 'cache_key')