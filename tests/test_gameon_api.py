import os
os.environ.setdefault('DATABASE_PATH', 'test_multiplicationmaster.db')
os.environ.setdefault('DATABASE_URL', 'sqlite:///test_multiplicationmaster.db')

import unittest
from fastapi.testclient import TestClient

from main_fastapi import app
from database import init_db, SessionLocal
from gameon.models.models import User, Score, Achievement


class GameOnApiTest(unittest.TestCase):
    def setUp(self):
        init_db()
        db = SessionLocal()
        db.query(Score).delete()
        db.query(Achievement).delete()
        db.query(User).delete()
        db.commit()
        db.close()
        self.client = TestClient(app)

    def db(self):
        return SessionLocal()

    def test_getuser_creates_user_and_sets_cookie(self):
        response = self.client.get('/gameon/getuser')
        self.assertEqual(response.status_code, 200)
        self.assertIn('wsuser', response.cookies)
        self.assertIsInstance(response.json()['id'], int)
        session = self.db()
        self.assertEqual(1, session.query(User).count())
        session.close()

    def test_getuser_is_stable_across_requests(self):
        first = self.client.get('/gameon/getuser').json()
        second = self.client.get('/gameon/getuser').json()
        self.assertEqual(first['id'], second['id'])
        session = self.db()
        self.assertEqual(1, session.query(User).count())
        session.close()

    def test_savescore_persists_and_is_returned(self):
        self.client.get('/gameon/getuser')
        response = self.client.get('/gameon/savescore', params={'score': 42, 'game_mode': 3})
        self.assertEqual('success', response.json())
        self.assertEqual([{'score': 42, 'game_mode': 3}], self.client.get('/gameon/getuser').json()['scores'])

    def test_deleteallscores_removes_only_own_scores(self):
        self.client.get('/gameon/getuser')
        self.client.get('/gameon/savescore', params={'score': 10, 'game_mode': 0})
        session = self.db()
        other = User(external_id='other-user')
        session.add(other)
        session.commit()
        session.add(Score(user_id=other.id, score=99, game_mode=0))
        session.commit()
        session.close()

        self.assertEqual('success', self.client.get('/gameon/deleteallscores').json())
        self.assertEqual([], self.client.get('/gameon/getuser').json()['scores'])
        session = self.db()
        self.assertEqual(1, session.query(Score).count())
        session.close()

    def test_saveachievement_persists(self):
        self.client.get('/gameon/getuser')
        self.assertEqual('success', self.client.get('/gameon/saveachievement', params={'type': 7}).json())
        self.assertEqual([{'type': 7}], self.client.get('/gameon/getuser').json()['achievements'])

    def test_save_settings_roundtrip(self):
        self.client.get('/gameon/getuser')
        self.assertEqual('success', self.client.get('/gameon/savevolume', params={'volume': 0.25}).json())
        self.assertEqual('success', self.client.get('/gameon/savemute', params={'mute': 1}).json())
        self.assertEqual('success', self.client.get('/gameon/savelevelsunlocked', params={'levels_unlocked': 5}).json())
        self.assertEqual(
            'success',
            self.client.get('/gameon/savedifficultiesunlocked', params={'difficulties_unlocked': 2}).json(),
        )
        body = self.client.get('/gameon/getuser').json()
        self.assertEqual(0.25, body['volume'])
        self.assertEqual(1, body['mute'])
        self.assertEqual(5, body['levels_unlocked'])
        self.assertEqual(2, body['difficulties_unlocked'])

    def test_isgold_reflects_makegold(self):
        self.client.get('/gameon/getuser')
        self.assertEqual('', self.client.get('/gameon/isgold').json())
        self.client.get('/gameon/makegold', follow_redirects=False)
        self.assertEqual('success', self.client.get('/gameon/isgold').json())
        self.client.get('/gameon/makegold', params={'reverse': True})
        self.assertEqual('', self.client.get('/gameon/isgold').json())

    def test_trailing_slash_redirects(self):
        response = self.client.get('/contact/', follow_redirects=False)
        self.assertEqual(307, response.status_code)
        self.assertEqual('/contact', response.headers['location'])


if __name__ == '__main__':
    unittest.main()
