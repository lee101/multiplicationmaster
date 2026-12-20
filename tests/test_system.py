import os
os.environ.setdefault('DATABASE_PATH', 'test_multiplicationmaster.db')
os.environ.setdefault('DATABASE_URL', 'sqlite:///test_multiplicationmaster.db')

import unittest
from fastapi.testclient import TestClient
from main_fastapi import app


class WebsiteUnitTest(unittest.TestCase):
    def setUp(self):
        self.client = TestClient(app)

    def test_homepage(self):
        response = self.client.get('/')
        self.assertEqual(response.status_code, 200)
        self.assertIn(b'<html', response.content.lower())

    def test_contact(self):
        response = self.client.get('/contact')
        self.assertEqual(response.status_code, 200)

    def test_privacy(self):
        response = self.client.get('/privacy')
        self.assertEqual(response.status_code, 200)

    def test_terms(self):
        response = self.client.get('/terms')
        self.assertEqual(response.status_code, 200)

    def test_tests_page(self):
        response = self.client.get('/tests?test=true')
        self.assertEqual(response.status_code, 200)
        self.assertIn(b'Jasmine', response.content)

    def test_gameon_tests_page(self):
        response = self.client.get('/gameon/tests?test=true')
        self.assertEqual(response.status_code, 200)
        self.assertIn(b'Jasmine', response.content)

    def test_ping(self):
        response = self.client.get('/ping')
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json(), {'status': 'ok'})

    def test_sitemap(self):
        response = self.client.get('/sitemap')
        self.assertEqual(response.status_code, 200)
        self.assertIn('<urlset', response.text)

    def test_sitemap_xml_alias(self):
        response = self.client.get('/sitemap.xml')
        self.assertEqual(response.status_code, 200)
        self.assertIn('<urlset', response.text)

    def test_robots_txt(self):
        response = self.client.get('/robots.txt')
        self.assertEqual(response.status_code, 200)
        self.assertIn('User-agent: *', response.text)
        self.assertIn('/sitemap.xml', response.text)

    def test_gameon_getuser(self):
        response = self.client.get('/gameon/getuser')
        self.assertEqual(response.status_code, 200)
        body = response.json()
        self.assertIn('id', body)
        self.assertIn('gold', body)


if __name__ == '__main__':
    unittest.main()
