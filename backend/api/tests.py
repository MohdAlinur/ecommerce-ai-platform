import base64
import io
import json
import os
import tempfile
from decimal import Decimal
from unittest.mock import patch

from django.contrib import admin
from django.contrib.auth.models import User
from django.core.cache import caches
from django.core.files.uploadedfile import SimpleUploadedFile
from django.db import connection
from django.test import override_settings
from django.test.utils import CaptureQueriesContext
from PIL import Image
from rest_framework import status
from rest_framework.test import APITestCase

from .models import (
    AIChatCacheEntry,
    Banner,
    Category,
    CustomerProfile,
    Order,
    OrderItem,
    Product,
    Review,
    SupportKnowledgeBase,
)
from .views import invalidate_ai_chat_caches


class OrdersSeamTests(APITestCase):
    def setUp(self):
        caches['default'].clear()
        caches['throttle'].clear()
        self.category = Category.objects.create(name='Smartphones', slug='smartphones')
        self.budget_phone = Product.objects.create(
            category=self.category,
            name='Redmi 14C',
            brand='Xiaomi',
            product_code='XM-14C',
            description='Budget smartphone',
            cash_discount_price=Decimal('2000.00'),
            regular_price=Decimal('2200.00'),
            stock=5,
        )
        self.flagship_phone = Product.objects.create(
            category=self.category,
            name='Galaxy S25',
            brand='Samsung',
            product_code='SM-S25',
            description='Flagship smartphone',
            cash_discount_price=Decimal('60000.00'),
            regular_price=Decimal('65000.00'),
            stock=3,
        )
        self.customer = User.objects.create_user(
            username='buyer1',
            email='buyer1@example.com',
            password='Password123!',
            first_name='Buyer',
            last_name='One',
        )
        self.other_customer = User.objects.create_user(
            username='buyer2',
            email='buyer2@example.com',
            password='Password123!',
            first_name='Buyer',
            last_name='Two',
        )

    def test_order_ignores_client_shipping_fee_and_computes_server_total(self):
        self.client.force_authenticate(user=self.customer)
        response = self.client.post(
            '/api/orders/',
            {
                'items': [{'product_id': self.budget_phone.id, 'quantity': 1}],
                'shipping': {'name': 'Buyer One', 'email': 'buyer1@example.com', 'phone': '01711111111', 'address': 'Road 1'},
                'payment_method': 'cod',
                'shipping_fee': -5000,
            },
            format='json',
        )
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertEqual(Decimal(str(response.data['shipping_fee'])), Decimal('120.00'))
        self.assertEqual(Decimal(str(response.data['total_amount'])), Decimal('2120.00'))

        free_ship_res = self.client.post(
            '/api/orders/',
            {
                'items': [{'product_id': self.flagship_phone.id, 'quantity': 1}],
                'shipping': {'name': 'Buyer One', 'email': 'buyer1@example.com', 'phone': '01711111111', 'address': 'Road 1'},
                'payment_method': 'cod',
                'shipping_fee': 999,
            },
            format='json',
        )
        self.assertEqual(free_ship_res.status_code, status.HTTP_201_CREATED)
        self.assertEqual(Decimal(str(free_ship_res.data['shipping_fee'])), Decimal('0.00'))
        self.assertEqual(Decimal(str(free_ship_res.data['total_amount'])), Decimal('60000.00'))

    def test_order_rejects_invalid_and_boolean_quantities(self):
        self.client.force_authenticate(user=self.customer)
        for bad_qty in (0, -2, True, 1.5, 'abc', '²', 1001):
            response = self.client.post(
                '/api/orders/',
                {
                    'items': [{'product_id': self.budget_phone.id, 'quantity': bad_qty}],
                    'shipping': {'name': 'Buyer One', 'email': 'buyer1@example.com', 'phone': '01711111111', 'address': 'Road 1'},
                    'payment_method': 'cod',
                },
                format='json',
            )
            self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST, f'Failed to reject quantity={bad_qty!r}')

        for bad_pid in (True, '²', 'abc', None):
            response = self.client.post(
                '/api/orders/',
                {
                    'items': [{'product_id': bad_pid, 'quantity': 1}],
                    'shipping': {'name': 'Buyer One', 'email': 'buyer1@example.com', 'phone': '01711111111', 'address': 'Road 1'},
                    'payment_method': 'cod',
                },
                format='json',
            )
            self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST, f'Failed to reject product_id={bad_pid!r}')

    def test_order_partial_update_restores_stock_once_and_blocks_put_and_empty_card_paid_bypass(self):
        self.client.force_authenticate(user=self.customer)
        empty_card = self.client.post(
            '/api/orders/',
            {
                'items': [{'product_id': self.budget_phone.id, 'quantity': 1}],
                'shipping': {'name': 'Buyer One', 'email': 'buyer1@example.com', 'phone': '01711111111', 'address': 'Road 1'},
                'payment_method': 'card',
                'payment_details': {},
            },
            format='json',
        )
        self.assertEqual(empty_card.status_code, status.HTTP_400_BAD_REQUEST)

        empty_bkash = self.client.post(
            '/api/orders/',
            {
                'items': [{'product_id': self.budget_phone.id, 'quantity': 1}],
                'shipping': {'name': 'Buyer One', 'email': 'buyer1@example.com', 'phone': '01711111111', 'address': 'Road 1'},
                'payment_method': 'bkash',
                'payment_details': {'payment_phone': '01711111111'},
            },
            format='json',
        )
        self.assertEqual(empty_bkash.status_code, status.HTTP_400_BAD_REQUEST)

        bkash_ok = self.client.post(
            '/api/orders/',
            {
                'items': [{'product_id': self.budget_phone.id, 'quantity': 2}],
                'shipping': {'name': 'Buyer One', 'email': 'buyer1@example.com', 'phone': '01711111111', 'address': 'Road 1'},
                'payment_method': 'bkash',
                'payment_details': {'payment_phone': '01711111111', 'bkash_trx_id': 'TRX998877'},
            },
            format='json',
        )
        self.assertEqual(bkash_ok.status_code, status.HTTP_201_CREATED)
        self.assertEqual(bkash_ok.data['payment_status'], 'PROCESSING')
        order_id = bkash_ok.data['id']
        self.budget_phone.refresh_from_db()
        self.assertEqual(self.budget_phone.stock, 3)

        staff = User.objects.create_user(username='ops_staff', email='ops@example.com', password='Password123!', is_staff=True)
        self.client.force_authenticate(user=staff)

        put_res = self.client.put(f'/api/orders/{order_id}/', {'status': 'CANCELLED'}, format='json')
        self.assertEqual(put_res.status_code, status.HTTP_405_METHOD_NOT_ALLOWED)

        first_cancel = self.client.patch(f'/api/orders/{order_id}/', {'status': 'CANCELLED'}, format='json')
        self.assertEqual(first_cancel.status_code, status.HTTP_200_OK)
        self.budget_phone.refresh_from_db()
        self.assertEqual(self.budget_phone.stock, 5)

        second_cancel = self.client.patch(f'/api/orders/{order_id}/', {'status': 'CANCELLED'}, format='json')
        self.assertEqual(second_cancel.status_code, status.HTTP_200_OK)
        self.budget_phone.refresh_from_db()
        self.assertEqual(self.budget_phone.stock, 5)

    def test_order_aggregates_duplicate_product_ids_to_prevent_oversell(self):
        self.client.force_authenticate(user=self.customer)
        response = self.client.post(
            '/api/orders/',
            {
                'items': [
                    {'product_id': self.flagship_phone.id, 'quantity': 2},
                    {'product_id': self.flagship_phone.id, 'quantity': 2},
                ],
                'shipping': {'name': 'Buyer One', 'email': 'buyer1@example.com', 'phone': '01711111111', 'address': 'Road 1'},
                'payment_method': 'cod',
            },
            format='json',
        )
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.flagship_phone.refresh_from_db()
        self.assertEqual(self.flagship_phone.stock, 3)

    def test_customer_can_cancel_own_pending_order_and_restore_stock(self):
        self.client.force_authenticate(user=self.customer)
        create_res = self.client.post(
            '/api/orders/',
            {
                'items': [{'product_id': self.budget_phone.id, 'quantity': 2}],
                'shipping': {'name': 'Buyer One', 'email': 'buyer1@example.com', 'phone': '01711111111', 'address': 'Road 1'},
                'payment_method': 'cod',
            },
            format='json',
        )
        self.assertEqual(create_res.status_code, status.HTTP_201_CREATED)
        order_id = create_res.data['id']
        self.budget_phone.refresh_from_db()
        self.assertEqual(self.budget_phone.stock, 3)

        cancel_res = self.client.post(f'/api/orders/{order_id}/cancel/')
        self.assertEqual(cancel_res.status_code, status.HTTP_200_OK)
        self.assertEqual(cancel_res.data['status'], 'CANCELLED')
        self.budget_phone.refresh_from_db()
        self.assertEqual(self.budget_phone.stock, 5)

    def test_customer_cannot_view_or_cancel_another_users_order_via_email_match(self):
        self.client.force_authenticate(user=self.customer)
        create_res = self.client.post(
            '/api/orders/',
            {
                'items': [{'product_id': self.budget_phone.id, 'quantity': 1}],
                'shipping': {'name': 'Gift Recipient', 'email': self.other_customer.email, 'phone': '01722222222', 'address': 'Road 2'},
                'payment_method': 'cod',
            },
            format='json',
        )
        self.assertEqual(create_res.status_code, status.HTTP_201_CREATED)
        order_id = create_res.data['id']

        self.client.force_authenticate(user=self.other_customer)
        list_res = self.client.get('/api/orders/')
        self.assertEqual(list_res.status_code, status.HTTP_200_OK)
        self.assertEqual(len(list_res.data), 0)

        cancel_res = self.client.post(f'/api/orders/{order_id}/cancel/')
        self.assertEqual(cancel_res.status_code, status.HTTP_404_NOT_FOUND)
        self.assertEqual(Order.objects.get(id=order_id).status, 'PENDING')

        # Even if an order becomes orphaned (user=None after user deletion), another user with that email cannot access it.
        Order.objects.filter(id=order_id).update(user=None)
        orphaned_list = self.client.get('/api/orders/')
        self.assertEqual(len(orphaned_list.data), 0)
        orphaned_cancel = self.client.post(f'/api/orders/{order_id}/cancel/')
        self.assertEqual(orphaned_cancel.status_code, status.HTTP_404_NOT_FOUND)


class _FakeHttpResponse:
    def __init__(self, payload: dict):
        self._bytes = json.dumps(payload).encode('utf-8')

    def read(self):
        return self._bytes

    def __enter__(self):
        return self

    def __exit__(self, exc_type, exc, tb):
        return False


def _make_jpeg_bytes() -> bytes:
    buf = io.BytesIO()
    Image.new('RGB', (4, 4), color=(12, 34, 56)).save(buf, format='JPEG')
    return buf.getvalue()


class ProfileAuthSeamTests(APITestCase):
    def setUp(self):
        caches['default'].clear()
        caches['throttle'].clear()
        self.user = User.objects.create_user(
            username='profileuser',
            email='profile@example.com',
            password='Password123!',
            first_name='Profile',
            last_name='User',
        )
        self.other_user = User.objects.create_user(
            username='otheruser',
            email='other@example.com',
            password='Password123!',
        )
        CustomerProfile.objects.create(user=self.other_user, phone_number='01799999999')

    def test_password_change_requires_current_password_for_both_aliases_and_keeps_session(self):
        logged_in = self.client.login(username='profileuser', password='Password123!')
        self.assertTrue(logged_in)

        for field_name in ('new_password', 'password'):
            res_missing = self.client.patch(
                '/api/auth/profile/',
                {field_name: 'NewPassword456!'},
                format='json',
            )
            self.assertEqual(res_missing.status_code, status.HTTP_400_BAD_REQUEST, f'Missing current_password allowed for {field_name}')

        res_wrong = self.client.patch(
            '/api/auth/profile/',
            {'current_password': 'WrongPassword!', 'new_password': 'NewPassword456!'},
            format='json',
        )
        self.assertEqual(res_wrong.status_code, status.HTTP_400_BAD_REQUEST)

        res_ok = self.client.patch(
            '/api/auth/profile/',
            {'current_password': 'Password123!', 'new_password': 'NewPassword456!'},
            format='json',
        )
        self.assertEqual(res_ok.status_code, status.HTTP_200_OK)
        self.user.refresh_from_db()
        self.assertTrue(self.user.check_password('NewPassword456!'))

        # Session must remain authenticated after password update.
        still_authed = self.client.get('/api/auth/profile/')
        self.assertEqual(still_authed.status_code, status.HTTP_200_OK)

    def test_profile_update_does_not_partially_commit_when_phone_conflicts(self):
        self.client.force_authenticate(user=self.user)
        res = self.client.patch(
            '/api/auth/profile/',
            {'email': 'changed@example.com', 'phone': '01799999999'},
            format='json',
        )
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)
        self.user.refresh_from_db()
        self.assertEqual(self.user.email, 'profile@example.com')

    def test_avatar_upload_validates_image_and_renames_dangerous_extension(self):
        self.client.force_authenticate(user=self.user)
        with tempfile.TemporaryDirectory() as tmp_media:
            with override_settings(MEDIA_ROOT=tmp_media):
                bad_file = SimpleUploadedFile('fake.png', b'not-a-valid-image', content_type='image/png')
                bad_res = self.client.patch('/api/auth/profile/', {'avatar': bad_file}, format='multipart')
                self.assertEqual(bad_res.status_code, status.HTTP_400_BAD_REQUEST)

                oversized = SimpleUploadedFile('big.jpg', b'a' * (5 * 1024 * 1024 + 1), content_type='image/jpeg')
                big_res = self.client.patch('/api/auth/profile/', {'avatar': oversized}, format='multipart')
                self.assertEqual(big_res.status_code, status.HTTP_400_BAD_REQUEST)

                bomb_file = SimpleUploadedFile('bomb.jpg', _make_jpeg_bytes(), content_type='image/jpeg')
                with patch('api.views.Image.open', side_effect=Image.DecompressionBombError('Too many pixels')):
                    bomb_res = self.client.patch('/api/auth/profile/', {'avatar': bomb_file}, format='multipart')
                self.assertEqual(bomb_res.status_code, status.HTTP_400_BAD_REQUEST)

                polyglot = SimpleUploadedFile('evil.html', _make_jpeg_bytes(), content_type='text/html')
                ok_res = self.client.patch('/api/auth/profile/', {'avatar': polyglot}, format='multipart')
                self.assertEqual(ok_res.status_code, status.HTTP_200_OK)
                avatar_url = ok_res.data['avatar_url']
                self.assertIsNotNone(avatar_url)
                self.assertTrue(avatar_url.startswith('http://testserver/'), avatar_url)
                self.assertTrue(avatar_url.endswith('.jpg'), avatar_url)
                self.assertNotIn('.html', avatar_url)

                profile = CustomerProfile.objects.get(user=self.user)
                saved_path = profile.avatar.path
                self.assertTrue(os.path.exists(saved_path))
                self.assertGreater(os.path.getsize(saved_path), 0)

    def test_google_login_fails_closed_and_verifies_audience_and_email_verified(self):
        with override_settings(GOOGLE_CLIENT_ID=''):
            res_unconfigured = self.client.post('/api/auth/google/', {'token': 'any-token'}, format='json')
            self.assertEqual(res_unconfigured.status_code, status.HTTP_503_SERVICE_UNAVAILABLE)

        with override_settings(GOOGLE_CLIENT_ID='aura-client-id.apps.googleusercontent.com'):
            wrong_aud = _FakeHttpResponse({
                'email': 'guser@example.com',
                'email_verified': 'true',
                'aud': 'other-app.apps.googleusercontent.com',
                'iss': 'https://accounts.google.com',
                'name': 'Google User',
            })
            with patch('api.views.urllib.request.urlopen', return_value=wrong_aud):
                res_aud = self.client.post('/api/auth/google/', {'token': 'tok-1'}, format='json')
                self.assertEqual(res_aud.status_code, status.HTTP_400_BAD_REQUEST)

            unverified = _FakeHttpResponse({
                'email': 'guser@example.com',
                'aud': 'aura-client-id.apps.googleusercontent.com',
                'iss': 'https://accounts.google.com',
                'name': 'Google User',
            })
            with patch('api.views.urllib.request.urlopen', return_value=unverified):
                res_unverified = self.client.post('/api/auth/google/', {'token': 'tok-2'}, format='json')
                self.assertEqual(res_unverified.status_code, status.HTTP_400_BAD_REQUEST)

            bad_iss = _FakeHttpResponse({
                'email': 'guser@example.com',
                'email_verified': 'true',
                'aud': 'aura-client-id.apps.googleusercontent.com',
                'iss': 'https://evil.example.com',
                'name': 'Google User',
            })
            with patch('api.views.urllib.request.urlopen', return_value=bad_iss):
                res_iss = self.client.post('/api/auth/google/', {'token': 'tok-iss'}, format='json')
                self.assertEqual(res_iss.status_code, status.HTTP_400_BAD_REQUEST)

            pre_registered = _FakeHttpResponse({
                'email': self.user.email,
                'email_verified': 'true',
                'aud': 'aura-client-id.apps.googleusercontent.com',
                'iss': 'https://accounts.google.com',
                'name': 'Profile User',
            })
            with patch('api.views.urllib.request.urlopen', return_value=pre_registered):
                res_conflict = self.client.post('/api/auth/google/', {'token': 'tok-conflict'}, format='json')
                self.assertEqual(res_conflict.status_code, status.HTTP_409_CONFLICT)

            valid = _FakeHttpResponse({
                'email': 'guser@example.com',
                'email_verified': 'true',
                'aud': 'aura-client-id.apps.googleusercontent.com',
                'iss': 'https://accounts.google.com',
                'name': 'Google User',
            })
            with patch('api.views.urllib.request.urlopen', return_value=valid):
                res_ok = self.client.post('/api/auth/google/', {'token': 'tok-3'}, format='json')
                self.assertEqual(res_ok.status_code, status.HTTP_200_OK)
                self.assertEqual(res_ok.data['email'], 'guser@example.com')

            User.objects.filter(email='guser@example.com').update(is_active=False)
            inactive_resp = _FakeHttpResponse({
                'email': 'guser@example.com',
                'email_verified': 'true',
                'aud': 'aura-client-id.apps.googleusercontent.com',
                'iss': 'https://accounts.google.com',
                'name': 'Google User',
            })
            with patch('api.views.urllib.request.urlopen', return_value=inactive_resp):
                res_inactive = self.client.post('/api/auth/google/', {'token': 'tok-inactive'}, format='json')
                self.assertEqual(res_inactive.status_code, status.HTTP_403_FORBIDDEN)

    def test_auth_rate_throttle_survives_cache_clear_and_xff_spoofing_and_basic_auth_disabled(self):
        basic_creds = base64.b64encode(b'profileuser:Password123!').decode('ascii')
        basic_res = self.client.get('/api/auth/profile/', HTTP_AUTHORIZATION=f'Basic {basic_creds}')
        self.assertEqual(basic_res.status_code, status.HTTP_403_FORBIDDEN)

        for i in range(30):
            res = self.client.post(
                '/api/auth/login/',
                {},
                format='json',
                HTTP_X_FORWARDED_FOR=f'203.0.113.{i + 1}',
            )
            self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)
            if i == 15:
                invalidate_ai_chat_caches()

        throttled = self.client.post(
            '/api/auth/login/',
            {},
            format='json',
            HTTP_X_FORWARDED_FOR='203.0.113.99',
        )
        self.assertEqual(throttled.status_code, status.HTTP_429_TOO_MANY_REQUESTS)

    def test_create_admin_requires_superuser_and_min_password_length(self):
        non_super_staff = User.objects.create_user(
            username='staffonly',
            email='staffonly@example.com',
            password='Password123!',
            is_staff=True,
            is_superuser=False,
        )
        self.client.force_authenticate(user=non_super_staff)
        forbidden = self.client.post(
            '/api/admin/users/create-admin/',
            {'name': 'New Admin', 'email': 'newadmin@example.com', 'phone': '01711112222', 'password': 'Password123!'},
            format='json',
        )
        self.assertEqual(forbidden.status_code, status.HTTP_403_FORBIDDEN)

        superuser = User.objects.create_user(
            username='superadmin',
            email='super@example.com',
            password='Password123!',
            is_staff=True,
            is_superuser=True,
        )
        self.client.force_authenticate(user=superuser)
        weak_pw = self.client.post(
            '/api/admin/users/create-admin/',
            {'name': 'New Admin', 'email': 'newadmin@example.com', 'phone': '01711112222', 'password': '123'},
            format='json',
        )
        self.assertEqual(weak_pw.status_code, status.HTTP_400_BAD_REQUEST)


class CatalogHighlightsReviewsBannersTests(APITestCase):
    def setUp(self):
        caches['default'].clear()
        caches['throttle'].clear()
        self.category = Category.objects.create(name='Smartphones', slug='smartphones')
        self.product = Product.objects.create(
            category=self.category,
            name='Apple Watch Series 10',
            brand='Apple',
            product_code='AW-10',
            description='',
            cash_discount_price=Decimal('45000.00'),
            regular_price=Decimal('48000.00'),
            stock=4,
            specifications=[],
        )
        self.customer = User.objects.create_user(
            username='reviewer1',
            email='reviewer1@example.com',
            password='Password123!',
        )
        self.staff = User.objects.create_user(
            username='admin1',
            email='admin1@example.com',
            password='Password123!',
            is_staff=True,
        )

    def test_product_list_get_does_not_mutate_database(self):
        caches['default'].delete('aura_catalog_healed_v16')
        with CaptureQueriesContext(connection) as ctx:
            res = self.client.get('/api/products/')
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        write_queries = [
            q['sql'] for q in ctx.captured_queries
            if q['sql'].lstrip().upper().startswith(('INSERT', 'UPDATE', 'DELETE'))
        ]
        self.assertEqual(write_queries, [], f'GET /api/products/ executed write queries: {write_queries}')
        self.assertIsNone(caches['default'].get('aura_catalog_healed_v16'))

    def test_store_highlights_returns_null_rating_without_approved_reviews(self):
        Review.objects.create(
            product=self.product,
            user=self.customer,
            user_name='Reviewer One',
            rating=5,
            comment='Pending review',
            is_approved=False,
        )
        res_empty = self.client.get('/api/store-highlights/')
        self.assertEqual(res_empty.status_code, status.HTTP_200_OK)
        self.assertIsNone(res_empty.data['average_store_rating'])

        Review.objects.create(
            product=self.product,
            user=self.customer,
            user_name='Reviewer One',
            rating=4,
            comment='Approved review',
            is_approved=True,
        )
        res_rated = self.client.get('/api/store-highlights/')
        self.assertEqual(res_rated.status_code, status.HTTP_200_OK)
        self.assertEqual(res_rated.data['average_store_rating'], 4.0)

    def test_review_creation_enforces_rating_bounds_and_ignores_is_approved_override(self):
        self.client.force_authenticate(user=self.customer)
        for bad_rating in (0, 6):
            res_bad = self.client.post(
                '/api/reviews/',
                {'product': self.product.id, 'user_name': 'Reviewer One', 'rating': bad_rating, 'comment': 'Bad range'},
                format='json',
            )
            self.assertEqual(res_bad.status_code, status.HTTP_400_BAD_REQUEST, f'Failed to reject rating={bad_rating}')

        res_ok = self.client.post(
            '/api/reviews/',
            {'product': self.product.id, 'user_name': 'Reviewer One', 'rating': 5, 'comment': 'Great hardware', 'is_approved': False},
            format='json',
        )
        self.assertEqual(res_ok.status_code, status.HTTP_201_CREATED)
        created = Review.objects.get(id=res_ok.data['id'])
        self.assertTrue(created.is_approved)

    def test_banners_visibility_and_admin_registrations(self):
        active_banner = Banner.objects.create(title='Active Promo', is_active=True)
        Banner.objects.create(title='Draft Promo', is_active=False)

        anon_res = self.client.get('/api/banners/')
        self.assertEqual(anon_res.status_code, status.HTTP_200_OK)
        self.assertEqual([b['id'] for b in anon_res.data], [active_banner.id])

        self.client.force_authenticate(user=self.staff)
        staff_res = self.client.get('/api/banners/')
        self.assertEqual(staff_res.status_code, status.HTTP_200_OK)
        self.assertEqual(len(staff_res.data), 2)

        for model_cls in (Banner, SupportKnowledgeBase, AIChatCacheEntry):
            self.assertIn(model_cls, admin.site._registry)

    def test_order_item_and_product_media_urls_use_request_host(self):
        self.client.force_authenticate(user=self.customer)
        with tempfile.TemporaryDirectory() as tmp_media:
            with override_settings(MEDIA_ROOT=tmp_media):
                self.product.image = SimpleUploadedFile('watch.jpg', _make_jpeg_bytes(), content_type='image/jpeg')
                self.product.save()

                create_res = self.client.post(
                    '/api/orders/',
                    {
                        'items': [{'product_id': self.product.id, 'quantity': 1}],
                        'shipping': {'name': 'Buyer', 'email': self.customer.email, 'phone': '01700000001', 'address': 'Dhaka'},
                        'payment_method': 'cod',
                    },
                    format='json',
                )
                self.assertEqual(create_res.status_code, status.HTTP_201_CREATED)
                img_url = create_res.data['items'][0]['product_image']
                self.assertTrue(img_url.startswith('http://testserver/'), img_url)
                self.assertNotIn('127.0.0.1:8000', img_url)

                cancel_res = self.client.post(f"/api/orders/{create_res.data['id']}/cancel/")
                self.assertEqual(cancel_res.status_code, status.HTTP_200_OK)
                cancel_img = cancel_res.data['items'][0]['product_image']
                self.assertTrue(cancel_img.startswith('http://testserver/'), cancel_img)
                self.assertNotIn('127.0.0.1:8000', cancel_img)


class AISupportSeamTests(APITestCase):
    def setUp(self):
        caches['default'].clear()
        caches['throttle'].clear()
        self.category = Category.objects.create(name='Smartphones', slug='smartphones')
        self.product = Product.objects.create(
            category=self.category,
            name='Pixel 9a',
            brand='Google',
            product_code='GP-9A',
            description='Compact phone',
            cash_discount_price=Decimal('55000.00'),
            regular_price=Decimal('58000.00'),
            stock=6,
        )

    def test_support_guides_get_does_not_write_to_database(self):
        with CaptureQueriesContext(connection) as ctx:
            res = self.client.get('/api/support-guides/')
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual(SupportKnowledgeBase.objects.count(), 0)
        write_queries = [
            q['sql'] for q in ctx.captured_queries
            if q['sql'].lstrip().upper().startswith(('INSERT', 'UPDATE', 'DELETE'))
        ]
        self.assertEqual(write_queries, [])

    def test_ai_support_chat_avoids_catalog_writes_and_false_gateway_claims(self):
        payment_res = self.client.post(
            '/api/chat/support/',
            {'message': 'What payment methods do you accept?'},
            format='json',
        )
        self.assertEqual(payment_res.status_code, status.HTTP_200_OK)
        reply = payment_res.data['reply']
        self.assertNotIn('256-Bit SSL', reply)
        self.assertNotIn('Instant verification', reply)
        self.assertNotIn('Authorize & Pay', reply)

        caches['default'].delete('aura_catalog_healed_v16')
        with patch('api.ai_services._call_multi_agent_llm', return_value='Check out Pixel 9a.'), \
             patch('api.ai_services._fetch_compact_web_consensus', return_value=''), \
             CaptureQueriesContext(connection) as ctx:
            chat_res = self.client.post(
                '/api/chat/support/',
                {'message': 'Tell me about Pixel 9a specs'},
                format='json',
            )
        self.assertEqual(chat_res.status_code, status.HTTP_200_OK)
        self.assertIsNone(caches['default'].get('aura_catalog_healed_v16'))
        catalog_writes = [
            q['sql'] for q in ctx.captured_queries
            if q['sql'].lstrip().upper().startswith(('INSERT', 'UPDATE', 'DELETE'))
            and ('api_product' in q['sql'].lower() or 'api_category' in q['sql'].lower())
        ]
        self.assertEqual(catalog_writes, [])

    def test_analyze_product_ai_does_not_fabricate_rating_when_unrated(self):
        with patch('api.ai_services._fetch_web_review_evidence', return_value={'snippet': '', 'sources': []}), \
             patch('api.ai_services._call_multi_agent_llm', return_value=None):
            res = self.client.post(f'/api/products/{self.product.id}/analyze-ai/', {}, format='json')
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual(res.data['source'], 'none')
        self.assertEqual(res.data['sources'], [])
        self.assertIsNone(res.data['sentiment_score'])
        self.assertEqual(res.data['sentiment_label'], 'Unrated')
        self.assertNotIn('4.6/5', res.data['summary'])

    def test_analyze_product_ai_uses_reddit_quora_web_reviews_when_no_db_reviews(self):
        ddg_html = '''
        <div class="result">
          <a class="result__a" href="//duckduckgo.com/l/?uddg=https%3A%2F%2Fwww.reddit.com%2Fr%2Fhardware%2Fcomments%2Fabc%2Fpixel_9a&amp;rut=123">Reddit: Pixel 9a user review</a>
          <a class="result__snippet" href="//duckduckgo.com/l/?uddg=https%3A%2F%2Fwww.reddit.com%2Fr%2Fhardware%2Fcomments%2Fabc%2Fpixel_9a&amp;rut=123">Reddit owners praise the Pixel 9a battery life and clean camera performance for daily use.</a>
        </div>
        <div class="result">
          <a class="result__a" href="//duckduckgo.com/l/?uddg=https%3A%2F%2Fwww.quora.com%2FIs-Pixel-9a-worth-buying&amp;rut=456">Quora: Is Pixel 9a worth buying?</a>
          <a class="result__snippet" href="//duckduckgo.com/l/?uddg=https%3A%2F%2Fwww.quora.com%2FIs-Pixel-9a-worth-buying&amp;rut=456">Quora reviewers note fast charging is modest but display and software updates are strong.</a>
        </div>
        <div class="result">
          <a class="result__a" href="/y.js?ad_provider=1">Ad link</a>
          <a class="result__snippet" href="javascript:alert(1)">Unsafe ad snippet</a>
        </div>
        '''

        class _FakeHtmlResponse:
            def __enter__(self):
                return self

            def __exit__(self, *args):
                return False

            def read(self, _limit=None):
                return ddg_html.encode('utf-8')

        # 1) When LLM is unavailable, still returns honest Reddit/Quora snippet summary + safe https sources (no fabricated rating).
        with patch('api.ai_services.urllib.request.urlopen', return_value=_FakeHtmlResponse()), \
             patch('api.ai_services._call_multi_agent_llm', return_value=None):
            res_web_only = self.client.post(f'/api/products/{self.product.id}/analyze-ai/', {}, format='json')

        self.assertEqual(res_web_only.status_code, status.HTTP_200_OK)
        self.assertEqual(res_web_only.data['source'], 'web_community')
        self.assertIsNone(res_web_only.data['sentiment_score'])
        self.assertEqual(res_web_only.data['sentiment_label'], 'Web consensus')
        self.assertIn('Pixel 9a', res_web_only.data['summary'])
        urls = [s['url'] for s in res_web_only.data['sources']]
        self.assertIn('https://www.reddit.com/r/hardware/comments/abc/pixel_9a', urls)
        self.assertIn('https://www.quora.com/Is-Pixel-9a-worth-buying', urls)
        self.assertTrue(all(u.startswith('https://') for u in urls))

        # 2) When LLM succeeds, server preserves verified web sources and marks source=web_community.
        caches['default'].clear()
        llm_payload = json.dumps({
            'summary': 'Reddit and Quora users highlight dependable battery life and clean software, noting modest charging speeds.',
            'sentiment_score': 82,
            'sentiment_label': 'Positive',
            'key_strengths': ['Strong battery life', 'Clean software updates'],
            'areas_for_improvement': ['Modest charging speed'],
            'sources': [{'url': 'javascript:alert(1)', 'title': 'Injected'}],
        })
        with patch('api.ai_services.urllib.request.urlopen', return_value=_FakeHtmlResponse()), \
             patch('api.ai_services._call_multi_agent_llm', return_value=llm_payload):
            res_llm = self.client.post(f'/api/products/{self.product.id}/analyze-ai/', {}, format='json')

        self.assertEqual(res_llm.status_code, status.HTTP_200_OK)
        self.assertEqual(res_llm.data['source'], 'web_community')
        self.assertEqual(res_llm.data['sentiment_score'], 82)
        llm_urls = [s['url'] for s in res_llm.data['sources']]
        self.assertTrue(all(u.startswith('https://') for u in llm_urls))
        self.assertNotIn('javascript:alert(1)', llm_urls)

    def test_web_review_url_and_llm_payload_sanitization(self):
        from api.ai_services import _extract_safe_https_url, _source_label_for_url

        # Reject spoofed DuckDuckGo hosts, userinfo phishing URLs, IP literals, and non-443 ports
        self.assertEqual(
            _extract_safe_https_url('https://evilduckduckgo.com/l/?uddg=https%3A%2F%2Fexample.com'),
            'https://evilduckduckgo.com/l/?uddg=https%3A%2F%2Fexample.com',
        )
        self.assertEqual(_extract_safe_https_url('https://user:pass@reddit.com/r/tech'), '')
        self.assertEqual(_extract_safe_https_url('https://127.0.0.1/admin'), '')
        self.assertEqual(_extract_safe_https_url('https://example.com:8443/review'), '')
        self.assertEqual(_source_label_for_url('https://reddit.com.evil.com/post'), 'reddit.com.evil.com')
        self.assertEqual(_source_label_for_url('https://www.reddit.com/r/hardware/1'), 'Reddit')

        # Malformed LLM payload (boolean sentiment_score, string key_strengths) must be sanitized safely
        caches['default'].clear()
        malformed_llm = json.dumps({
            'summary': 'Public threads praise reliability.',
            'sentiment_score': True,
            'sentiment_label': 'Positive',
            'key_strengths': 'Great battery',
            'areas_for_improvement': 'None',
        })
        evidence = {
            'snippet': '[Reddit] Reliable daily mouse.',
            'sources': [{'url': 'https://www.reddit.com/r/hardware/comments/1/mouse', 'title': 'Reddit review'}],
        }
        with patch('api.ai_services._fetch_web_review_evidence', return_value=evidence), \
             patch('api.ai_services._call_multi_agent_llm', return_value=malformed_llm):
            res = self.client.post(f'/api/products/{self.product.id}/analyze-ai/', {}, format='json')

        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertIsNone(res.data['sentiment_score'])
        self.assertEqual(res.data['key_strengths'], [])
        self.assertEqual(res.data['areas_for_improvement'], [])

    def test_analyze_product_ai_returns_honest_ai_overview_when_web_scrape_empty(self):
        caches['default'].clear()
        llm_payload = json.dumps({
            'summary': 'While direct store reviews are not yet submitted, OnePlus 10R 5G is noted on Reddit and GSMArena for fast charging and smooth daily speed, with trade-offs around build materials.',
            'sentiment_score': 84,
            'sentiment_label': 'Positive',
            'key_strengths': ['Fast charging', 'Smooth daily performance'],
            'areas_for_improvement': ['Plastic frame', 'No headphone jack'],
        })
        with patch('api.ai_services._fetch_web_review_evidence', return_value={'snippet': '', 'sources': []}), \
             patch('api.ai_services._call_multi_agent_llm', return_value=llm_payload):
            res = self.client.post(f'/api/products/{self.product.id}/analyze-ai/', {}, format='json')

        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual(res.data['source'], 'ai_overview')
        self.assertIsNone(res.data['sentiment_score'])
        self.assertEqual(res.data['sentiment_label'], 'AI overview')
        self.assertEqual(res.data['sources'], [])
        self.assertIn('OnePlus 10R 5G', res.data['summary'])
        search_urls = [s['url'] for s in res.data.get('search_links', [])]
        self.assertTrue(any('reddit.com/search' in u for u in search_urls))
        self.assertTrue(any('quora.com/search' in u for u in search_urls))
        self.assertTrue(all(u.startswith('https://') for u in search_urls))

    def test_fetch_web_review_evidence_parses_reddit_json(self):
        from api.ai_services import _fetch_web_review_evidence

        caches['default'].clear()
        reddit_json = json.dumps({
            'data': {
                'children': [
                    {
                        'data': {
                            'title': 'OnePlus 10R 5G long term review',
                            'selftext': 'Battery charging is super fast and OxygenOS feels smooth for daily apps.',
                            'permalink': '/r/oneplus/comments/xyz/oneplus_10r_5g_review/',
                        }
                    }
                ]
            }
        }).encode('utf-8')

        class _FakeJsonResp:
            def __enter__(self):
                return self

            def __exit__(self, *args):
                return False

            def read(self, _limit=None):
                return reddit_json

        with patch('api.ai_services.urllib.request.urlopen', return_value=_FakeJsonResp()):
            evidence = _fetch_web_review_evidence('OnePlus 10R 5G')

        self.assertIn('Reddit', evidence['snippet'])
        self.assertTrue(any(s['url'].startswith('https://www.reddit.com/r/oneplus/') for s in evidence['sources']))

    def test_ai_prompts_contain_no_raw_globe_emoji(self):
        from api.ai_services import COMPACT_SHOPPING_PROMPT
        self.assertNotIn('🌐', COMPACT_SHOPPING_PROMPT)

    def test_store_reviews_llm_payload_is_strictly_sanitized(self):
        caches['default'].clear()
        Review.objects.create(
            product=self.product,
            user_name='Verified Buyer',
            rating=5,
            comment='Solid battery and crisp display.',
            is_approved=True,
        )
        malformed = json.dumps({
            'summary': 'Verified buyers love the display.',
            'sentiment_score': True,
            'sentiment_label': 'Positive',
            'key_strengths': 'Crisp display',
            'areas_for_improvement': {'note': 'none'},
        })
        with patch('api.ai_services._fetch_compact_web_consensus', return_value=''), \
             patch('api.ai_services._call_multi_agent_llm', return_value=malformed):
            res = self.client.post(f'/api/products/{self.product.id}/analyze-ai/', {}, format='json')

        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual(res.data['source'], 'store_reviews')
        self.assertIsNone(res.data['sentiment_score'])
        self.assertEqual(res.data['key_strengths'], [])
        self.assertEqual(res.data['areas_for_improvement'], [])

    def test_ai_rate_throttle_survives_default_cache_clear(self):
        for i in range(60):
            res = self.client.post('/api/chat/support/', {'message': 'hi'}, format='json')
            self.assertEqual(res.status_code, status.HTTP_200_OK)
            if i == 30:
                invalidate_ai_chat_caches()

        throttled = self.client.post('/api/chat/support/', {'message': 'hi'}, format='json')
        self.assertEqual(throttled.status_code, status.HTTP_429_TOO_MANY_REQUESTS)


class CarePagesAndTrackOrderTests(APITestCase):
    def setUp(self):
        caches['default'].clear()
        caches['throttle'].clear()
        self.user = User.objects.create_user(username='carebuyer', email='care@example.com', password='password123')
        self.category = Category.objects.create(name='Smartphones', slug='smartphones')
        self.product = Product.objects.create(
            category=self.category,
            name='OnePlus 10R 5G',
            brand='OnePlus',
            description='Fast charging smartphone',
            cash_discount_price=Decimal('31999.00'),
            regular_price=Decimal('38999.00'),
            stock=5,
        )
        self.order = Order.objects.create(
            user=self.user,
            customer_name='Care Buyer',
            customer_email='care@example.com',
            phone='01712345678',
            shipping_address='House 12, Dhanmondi',
            city='Dhaka',
            payment_method='bkash',
            payment_status='PAID',
            transaction_id='TXN-BKASH-ABC9988',
            bkash_trx_id='ABC9988',
            subtotal_amount=Decimal('31999.00'),
            shipping_fee=Decimal('0.00'),
            total_amount=Decimal('31999.00'),
            status='DELIVERED',
            tracking_number='STEADFAST-998877',
            courier_name='Steadfast',
        )
        OrderItem.objects.create(
            order=self.order,
            product=self.product,
            product_name_snapshot=self.product.name,
            quantity=2,
            price=Decimal('31999.00'),
        )

    def test_care_pages_get_is_readonly_and_returns_canonical_policies(self):
        with CaptureQueriesContext(connection) as queries:
            res = self.client.get('/api/care/pages/')

        self.assertEqual(res.status_code, status.HTTP_200_OK)
        writes = [
            q['sql'] for q in queries
            if q['sql'].lstrip().upper().startswith(('INSERT', 'UPDATE', 'DELETE'))
        ]
        self.assertEqual(writes, [])
        self.assertIn('pages', res.data)
        self.assertEqual(set(res.data['pages'].keys()), {'warranty', 'replacement', 'delivery', 'payments'})
        self.assertEqual(res.data['shipping_rules']['free_threshold'], 5000)
        self.assertEqual(res.data['shipping_rules']['standard_fee'], 120)

    def test_care_track_order_verifies_contact_masks_tracking_and_prevents_enumeration(self):
        # Missing order vs wrong contact (including non-ASCII email) must return identical generic 404 (never 500)
        res_missing = self.client.post('/api/care/track-order/', {'reference': '999999', 'contact': 'care@example.com'}, format='json')
        res_wrong = self.client.post('/api/care/track-order/', {'reference': str(self.order.id), 'contact': 'wrong@example.com'}, format='json')
        res_unicode = self.client.post('/api/care/track-order/', {'reference': str(self.order.id), 'contact': 'tést@example.com'}, format='json')
        self.assertEqual(res_missing.status_code, status.HTTP_404_NOT_FOUND)
        self.assertEqual(res_wrong.status_code, status.HTTP_404_NOT_FOUND)
        self.assertEqual(res_unicode.status_code, status.HTTP_404_NOT_FOUND)
        self.assertEqual(res_missing.data, res_wrong.data)
        self.assertEqual(res_missing.data, res_unicode.data)

        # Bangla phone digits normalize cleanly without crashing hmac.compare_digest
        res_bangla_phone = self.client.post('/api/care/track-order/', {'transaction_id': 'TXN-BKASH-ABC9988', 'contact': '০১৭১২৩৪৫৬৭৮'}, format='json')
        self.assertEqual(res_bangla_phone.status_code, status.HTTP_200_OK)
        self.assertEqual(res_bangla_phone.data['order_id'], self.order.id)

        # Valid unauthenticated match with BD phone format (+880 normalization) masks tracking & omits PII
        res_ok = self.client.post('/api/care/track-order/', {'reference': 'TXN-BKASH-ABC9988', 'contact': '+8801712345678'}, format='json')
        self.assertEqual(res_ok.status_code, status.HTTP_200_OK)
        self.assertEqual(res_ok.data['order_id'], self.order.id)
        self.assertEqual(res_ok.data['items_count'], 2)
        self.assertEqual(res_ok.data['tracking_number'], '****8877')
        for pii_field in ('shipping_address', 'customer_email', 'phone', 'customer_name', 'bkash_trx_id'):
            self.assertNotIn(pii_field, res_ok.data)
        self.assertTrue(res_ok.data['eligibility']['replacement_7day']['eligible'])
        self.assertEqual(res_ok.data['eligibility']['replacement_7day']['basis'], 'order_date')
        self.assertTrue(res_ok.data['eligibility']['official_warranty']['covered'])

        # Authenticated owner receives unmasked tracking number
        self.client.force_authenticate(user=self.user)
        res_owner = self.client.post('/api/care/track-order/', {'reference': str(self.order.id)}, format='json')
        self.assertEqual(res_owner.status_code, status.HTTP_200_OK)
        self.assertEqual(res_owner.data['tracking_number'], 'STEADFAST-998877')

        # Dedicated throttle blocks brute-force enumeration
        self.client.force_authenticate(user=None)
        caches['throttle'].clear()
        throttled_hit = False
        for _ in range(20):
            r = self.client.post('/api/care/track-order/', {'reference': '1', 'contact': 'nobody@example.com'}, format='json')
            if r.status_code == status.HTTP_429_TOO_MANY_REQUESTS:
                throttled_hit = True
                break
        self.assertTrue(throttled_hit)


class HealthAndDeploymentReadinessTests(APITestCase):
    def test_health_endpoint_returns_ok_with_db_and_cache_status_and_is_unthrottled(self):
        res = self.client.get('/api/health/')
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual(res.data['status'], 'ok')
        self.assertEqual(res.data['database'], 'ok')
        self.assertIn(res.data['cache'], ('redis', 'locmem'))
        self.assertEqual(res['Cache-Control'], 'no-store')

    def test_health_endpoint_returns_503_when_database_fails(self):
        with patch('api.views.connection.cursor', side_effect=RuntimeError('db down')):
            res = self.client.get('/api/health/')
        self.assertEqual(res.status_code, status.HTTP_503_SERVICE_UNAVAILABLE)
        self.assertEqual(res.data['status'], 'degraded')
        self.assertEqual(res.data['database'], 'error')

    def test_public_read_endpoints_emit_cache_control_headers(self):
        highlights = self.client.get('/api/store-highlights/')
        care = self.client.get('/api/care/pages/')
        self.assertEqual(highlights.status_code, status.HTTP_200_OK)
        self.assertEqual(care.status_code, status.HTTP_200_OK)
        self.assertIn('max-age=60', highlights.get('Cache-Control', ''))
        self.assertIn('max-age=60', care.get('Cache-Control', ''))

    def test_auth_config_exposes_public_google_client_id(self):
        with self.settings(GOOGLE_CLIENT_ID='123456-demo.apps.googleusercontent.com'):
            res = self.client.get('/api/auth/config/')
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual(res.data['google_client_id'], '123456-demo.apps.googleusercontent.com')
        self.assertIn('max-age=300', res.get('Cache-Control', ''))

        with self.settings(GOOGLE_CLIENT_ID=''):
            res_empty = self.client.get('/api/auth/config/')
        self.assertEqual(res_empty.status_code, status.HTTP_200_OK)
        self.assertEqual(res_empty.data['google_client_id'], '')

        # Never leak an accidentally pasted Google OAuth Client Secret (GOCSPX-*)
        with self.settings(GOOGLE_CLIENT_ID='GOCSPX-accidentally-pasted-secret'):
            res_secret = self.client.get('/api/auth/config/')
        self.assertEqual(res_secret.status_code, status.HTTP_200_OK)
        self.assertEqual(res_secret.data['google_client_id'], '')


