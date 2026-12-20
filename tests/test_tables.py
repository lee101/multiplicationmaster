import os
os.environ.setdefault('DATABASE_PATH', 'test_multiplicationmaster.db')
os.environ.setdefault('DATABASE_URL', 'sqlite:///test_multiplicationmaster.db')

import json
import re
import unittest
from fastapi.testclient import TestClient
from main_fastapi import app


class TimesTablesPagesTest(unittest.TestCase):
    def setUp(self):
        self.client = TestClient(app)

    def ld(self, html):
        m = re.search(r'<script type="application/ld\+json">(.*?)</script>', html, re.S)
        self.assertIsNotNone(m)
        return json.loads(m.group(1))

    def test_hub(self):
        r = self.client.get('/times-tables')
        self.assertEqual(r.status_code, 200)
        self.assertIn('id="tt-app" data-table="0"', r.text)
        self.assertIn('<link rel="canonical" href="https://multiplicationmaster.com/times-tables">', r.text)
        types = [g['@type'] for g in self.ld(r.text)['@graph']]
        self.assertIn('FAQPage', types)
        for n in range(1, 13):
            self.assertIn('href="/times-tables/%d"' % n, r.text)

    def test_each_table_page(self):
        for n in range(1, 13):
            r = self.client.get('/times-tables/%d' % n)
            self.assertEqual(r.status_code, 200, n)
            self.assertIn('<h1 class="tt-h1">%d Times Table Game</h1>' % n, r.text)
            self.assertIn('data-table="%d"' % n, r.text)
            self.assertIn('%d &times; 12 = <b>%d</b>' % (n, n * 12), r.text)
            self.assertNotIn('href="/times-tables/%d"' % n, r.text.split('Practise another')[1].split('</ul>')[0])
            faq = [g for g in self.ld(r.text)['@graph'] if g['@type'] == 'FAQPage'][0]
            self.assertTrue(faq['mainEntity'][0]['acceptedAnswer']['text'].endswith('%d x 12 = %d.' % (n, n * 12)))

    def test_bad_table_redirects(self):
        for bad in ('0', '13', 'abc', '07'):
            r = self.client.get('/times-tables/' + bad, follow_redirects=False)
            self.assertEqual(r.status_code, 301, bad)
            self.assertTrue(r.headers['location'].endswith('/times-tables'))

    def test_sitemap_lists_tables(self):
        r = self.client.get('/sitemap.xml')
        self.assertIn('https://multiplicationmaster.com/times-tables</loc>', r.text)
        self.assertIn('https://multiplicationmaster.com/times-tables/12</loc>', r.text)

    def test_home_links_trainer(self):
        r = self.client.get('/')
        self.assertIn('href="/times-tables"', r.text)

    def test_numberling_assets_exist(self):
        root = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'static', 'img', 'numberlings')
        for n in range(1, 13):
            p = os.path.join(root, 'n%d.webp' % n)
            self.assertTrue(os.path.exists(p), p)
            self.assertLess(os.path.getsize(p), 40000)


if __name__ == '__main__':
    unittest.main()
