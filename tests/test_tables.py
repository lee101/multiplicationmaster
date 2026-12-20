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

    def test_worksheets(self):
        r = self.client.get('/times-tables/7/worksheet')
        self.assertEqual(r.status_code, 200)
        self.assertIn('7 times table worksheet', r.text)
        self.assertEqual(r.text.split('<ol class="ws-grid">')[1].split('</ol>')[0].count('<li>'), 30)
        self.assertNotIn('noindex', r.text)
        # Canonical page is stable; seeded variants are noindex.
        self.assertEqual(r.text.split('<ol class="ws-grid">')[1].split('</ol>')[0],
                         self.client.get('/times-tables/7/worksheet').text.split('<ol class="ws-grid">')[1].split('</ol>')[0])
        r2 = self.client.get('/times-tables/7/worksheet?seed=42')
        self.assertIn('noindex', r2.text)
        self.assertEqual(self.client.get('/times-tables/worksheet').status_code, 200)
        self.assertEqual(self.client.get('/times-tables/99/worksheet', follow_redirects=False).status_code, 301)

    def test_worksheet_answers_correct(self):
        import tables_content
        for n in range(0, 13):
            ws = tables_content.worksheet(n)
            self.assertEqual(len(ws['qs']), 30)
            for q in ws['qs']:
                parts = q['text'].replace('&times;', 'x').replace('=', ' ').split()
                if '___' in parts:
                    a, prod = int(parts[0]), int(parts[-1])
                    self.assertEqual(a * q['answer'], prod)
                    if n:
                        self.assertTrue(n in (a, q['answer']))
                else:
                    a, b = int(parts[0]), int(parts[2])
                    self.assertEqual(a * b, q['answer'])
                    if n:
                        self.assertIn(n, (a, b))

    def test_service_worker_and_manifest(self):
        r = self.client.get('/sw.js')
        self.assertEqual(r.status_code, 200)
        self.assertIn('javascript', r.headers['content-type'])
        self.assertNotIn('__V__', r.text)
        self.assertNotIn('__STATIC__', r.text)
        self.assertEqual(r.headers['cache-control'], 'no-cache')
        m = self.client.get('/manifest.webapp').json()
        self.assertTrue(any(i['sizes'] == '512x512' for i in m['icons']))
        self.assertEqual(m['shortcuts'][0]['url'], '/times-tables')
        self.assertIn("serviceWorker.register('/sw.js')", self.client.get('/times-tables/4').text)

    def test_multiplication_chart(self):
        r = self.client.get('/multiplication-chart')
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.text.count('<td data-r='), 144)
        self.assertIn('data-c="12" class="sq">144</td>', r.text)
        self.ld(r.text)
        self.assertIn('multiplication-chart</loc>', self.client.get('/sitemap.xml').text)

    def test_numberling_assets_exist(self):
        root = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'static', 'img', 'numberlings')
        for n in range(1, 13):
            p = os.path.join(root, 'n%d.webp' % n)
            self.assertTrue(os.path.exists(p), p)
            self.assertLess(os.path.getsize(p), 40000)


if __name__ == '__main__':
    unittest.main()
