#!/usr/bin/env python

import os
import json
import urllib.parse
import uuid

from fastapi import FastAPI, Request, Depends, Cookie
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import HTMLResponse, RedirectResponse, Response, JSONResponse
from fastapi.templating import Jinja2Templates
from fastapi.staticfiles import StaticFiles
from starlette.types import ASGIApp, Receive, Scope, Send
from sqlalchemy.orm import Session
import logging

import fixtures
from ws import ws
from database import init_db, get_db
from static_version import STATIC_V
from gameon.models.models import User, Score, Achievement
from gameon.gameon_utils import GameOnUtils

DEV = os.environ.get('DEV', 'false').lower() == 'true'
STATIC_URL = '' if DEV else os.environ.get('STATIC_URL', 'https://multiplicationmasterstatic.multiplicationmaster.com')


class CachedStaticFiles(StaticFiles):
    async def get_response(self, path, scope):
        resp = await super().get_response(path, scope)
        if resp.status_code == 200 and "cache-control" not in resp.headers:
            qs = scope.get("query_string", b"")
            resp.headers["Cache-Control"] = (
                "public, max-age=31536000, immutable" if b"v=" in qs else "public, max-age=86400"
            )
        return resp


class HeadToGetMiddleware:
    def __init__(self, app: ASGIApp):
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send):
        if scope["type"] == "http" and scope["method"] == "HEAD":
            head_scope = dict(scope, method="GET")

            async def send_no_body(message):
                if message["type"] == "http.response.body":
                    await send({"type": "http.response.body", "body": b"", "more_body": False})
                else:
                    await send(message)

            await self.app(head_scope, receive, send_no_body)
            return
        await self.app(scope, receive, send)


app = FastAPI(redirect_slashes=False)
app.add_middleware(GZipMiddleware, minimum_size=500)
app.add_middleware(HeadToGetMiddleware)

from seo_extra import build_router as seo_router
from seo_config import CFG as SEO_CFG
app.include_router(seo_router(SEO_CFG))

from blog import router as blog_router
app.include_router(blog_router)

from fastapi.responses import RedirectResponse as _Redir

@app.middleware("http")
async def legacy_domain_redirect(request, call_next):
    host = request.headers.get("host", "").split(":")[0].lower()
    if host in ("multiplicationmaster.v5games.com", "www.multiplicationmaster.com"):
        url = "https://multiplicationmaster.com" + request.url.path
        if request.url.query:
            url += "?" + request.url.query
        return _Redir(url, status_code=301)
    return await call_next(request)
templates = Jinja2Templates(directory=".")
templates.env.loader.searchpath.append("templates")
templates.env.loader.searchpath.append("gameon")

@app.on_event("startup")
async def startup_event():
    init_db()

@app.middleware("http")
async def attach_user_cookie(request: Request, call_next):
    response = await call_next(request)
    wsuser = getattr(request.state, 'wsuser', None)
    if wsuser:
        # Handlers return their own Response objects; the cookie must be set here.
        response.set_cookie('wsuser', wsuser, max_age=15724800, httponly=True, samesite='lax')
    if request.url.path.startswith('/gameon/') and not request.url.path.startswith('/gameon/static'):
        response.headers['Cache-Control'] = 'no-store'
    elif response.status_code == 200 and response.headers.get('content-type', '').startswith('text/html') and 'Cache-Control' not in response.headers:
        response.headers['Cache-Control'] = "public, max-age=60, s-maxage=600, stale-while-revalidate=86400, stale-if-error=86400"
    return response

def get_or_create_user(request: Request, db: Session) -> User:
    wsuser = request.cookies.get('wsuser')
    if not wsuser:
        wsuser = str(uuid.uuid4())
        request.state.wsuser = wsuser

    user = User.byExternalId(wsuser, session=db)
    if not user:
        user = User(external_id=wsuser, cookie_user=1)
        db.add(user)
        db.commit()
        db.refresh(user)
    return user

app.mount("/gameon/static", CachedStaticFiles(directory="gameon/static"), name="gameon_static")
app.mount("/static", CachedStaticFiles(directory="static"), name="static")

def get_template_values(request: Request, **kwargs):
    return {
        'request': request,
        'fixtures': fixtures,
        'ws': ws,
        'json': json,
        'GameOnUtils': GameOnUtils,
        'url': str(request.url),
        'host': request.url.hostname,
        'host_url': f"{request.url.scheme}://{request.url.netloc}",
        'path': request.url.path,
        'urlencode': urllib.parse.quote_plus,
        'static_url': STATIC_URL,
        'static_v': STATIC_V,
        **kwargs
    }

@app.get('/', response_class=HTMLResponse)
async def index(request: Request, noads: bool = False):
    return templates.TemplateResponse('index.jinja2', get_template_values(request, noads=noads))

import tables_content


def _tables_response(request: Request, page):
    graph = [
        {"@type": "WebApplication", "name": page["h1"], "url": "https://multiplicationmaster.com" + page["path"],
         "applicationCategory": "EducationalApplication", "operatingSystem": "Any", "isAccessibleForFree": True,
         "educationalLevel": "Primary school", "audience": {"@type": "EducationalAudience", "educationalRole": "student"},
         "offers": {"@type": "Offer", "price": "0", "priceCurrency": "USD"}},
        {"@type": "FAQPage", "mainEntity": [
            {"@type": "Question", "name": q, "acceptedAnswer": {"@type": "Answer", "text": a}} for q, a in page["faqs"]]},
        {"@type": "BreadcrumbList", "itemListElement": [
            {"@type": "ListItem", "position": 1, "name": "Multiplication Master", "item": "https://multiplicationmaster.com/"},
            {"@type": "ListItem", "position": 2, "name": "Times Tables", "item": "https://multiplicationmaster.com/times-tables"}]
            + ([{"@type": "ListItem", "position": 3, "name": page["h1"], "item": "https://multiplicationmaster.com" + page["path"]}] if page["n"] else [])},
    ]
    ld_json = json.dumps({"@context": "https://schema.org", "@graph": graph}).replace("</", "<\\/")
    return templates.TemplateResponse('tables.jinja2', get_template_values(request, page=page, ld_json=ld_json))


_SW_SRC = None


@app.get('/sw.js')
async def service_worker():
    global _SW_SRC
    if _SW_SRC is None:
        with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'static', 'js', 'sw.js')) as f:
            _SW_SRC = f.read().replace('__V__', STATIC_V).replace('__STATIC__', STATIC_URL)
    return Response(_SW_SRC, media_type='application/javascript',
                    headers={'Cache-Control': 'no-cache', 'Service-Worker-Allowed': '/'})


@app.get('/multiplication-chart', response_class=HTMLResponse)
async def multiplication_chart(request: Request):
    ld = {"@context": "https://schema.org", "@graph": [
        {"@type": "WebPage", "name": "Multiplication Chart 1-12", "url": "https://multiplicationmaster.com/multiplication-chart",
         "educationalLevel": "Primary school", "learningResourceType": "Chart"},
        {"@type": "BreadcrumbList", "itemListElement": [
            {"@type": "ListItem", "position": 1, "name": "Multiplication Master", "item": "https://multiplicationmaster.com/"},
            {"@type": "ListItem", "position": 2, "name": "Multiplication Chart", "item": "https://multiplicationmaster.com/multiplication-chart"}]}]}
    return templates.TemplateResponse('chart.jinja2', get_template_values(request, ld_json=json.dumps(ld).replace("</", "<\\/")))


@app.get('/times-tables', response_class=HTMLResponse)
async def times_tables(request: Request):
    return _tables_response(request, tables_content.hub_page())


def _worksheet_response(request: Request, n: int, seed):
    s = int(seed) if seed is not None and str(seed).isdigit() and len(str(seed)) < 10 else None
    ws = tables_content.worksheet(n, s)
    import random as _r
    return templates.TemplateResponse('worksheet.jinja2', get_template_values(
        request, ws=ws, noindex=s is not None, next_seed=_r.randint(1, 10**8)))


@app.get('/times-tables/worksheet', response_class=HTMLResponse)
async def worksheet_mixed(request: Request, seed: str = None):
    return _worksheet_response(request, 0, seed)


@app.get('/times-tables/{n}/worksheet', response_class=HTMLResponse)
async def worksheet_table(request: Request, n: str, seed: str = None):
    if not n.isdigit() or not 1 <= int(n) <= 12 or str(int(n)) != n:
        return RedirectResponse(url='/times-tables/worksheet', status_code=301)
    return _worksheet_response(request, int(n), seed)


@app.get('/times-tables/{n}', response_class=HTMLResponse)
async def times_table(request: Request, n: str):
    if not n.isdigit() or not 1 <= int(n) <= 12 or str(int(n)) != n:
        return RedirectResponse(url='/times-tables', status_code=301)
    return _tables_response(request, tables_content.table_page(int(n)))


@app.get('/tests', response_class=HTMLResponse)
async def tests(request: Request):
    return templates.TemplateResponse('tests.jinja2', get_template_values(request))

@app.get('/privacy', response_class=HTMLResponse)
async def privacy(request: Request):
    return templates.TemplateResponse('privacy.jinja2', get_template_values(request))

@app.get('/terms', response_class=HTMLResponse)
async def terms(request: Request):
    return templates.TemplateResponse('terms.jinja2', get_template_values(request))

@app.get('/contact', response_class=HTMLResponse)
async def contact(request: Request):
    return templates.TemplateResponse('contact.jinja2', get_template_values(request))

@app.get('/sitemap')
@app.get('/sitemap.xml')
async def sitemap(request: Request):
    content = templates.get_template('sitemap.xml').render(get_template_values(request))
    return Response(content=content, media_type='text/xml')

@app.get('/robots.txt')
async def robots(request: Request):
    return Response(
        content=f"User-agent: *\nDisallow:\nSitemap: https://{request.url.netloc}/sitemap.xml\n",
        media_type='text/plain'
    )

@app.get('/favicon.ico')
async def favicon():
    return RedirectResponse(url='/static/favicon.ico')

@app.get('/manifest.webapp')
async def manifest():
    return JSONResponse({
        "name": "Multiplication Master",
        "short_name": "Math Master",
        "start_url": "/",
        "display": "standalone",
        "background_color": "#f3f8fc",
        "theme_color": "#1e7d32",
        "description": "Free times tables practice and maths puzzle game for kids.",
        "icons": [
            {"src": "/static/img/multiplication-master-icon-bg128.png", "sizes": "128x128", "type": "image/png"},
            {"src": "/static/img/multiplication-master-promo-sq-bg256.png", "sizes": "256x256", "type": "image/png"},
            {"src": "/static/img/multiplication-master-promo-sq-bg512.png", "sizes": "512x512", "type": "image/png"},
        ],
        "shortcuts": [
            {"name": "Times Tables Trainer", "url": "/times-tables",
             "icons": [{"src": "/static/img/numberlings/n7.webp", "sizes": "256x256", "type": "image/webp"}]},
            {"name": "Puzzle game", "url": "/"},
        ],
    }, media_type="application/manifest+json")

@app.get('/ping')
async def ping():
    return JSONResponse({'status': 'ok'})

@app.get('/{url:path}/')
async def remove_trailing_slash(url: str):
    if not url:
        return RedirectResponse(url='/')
    return RedirectResponse(url=f'/{url}')

# Gameon API routes
@app.get('/gameon/tests', response_class=HTMLResponse)
async def gameon_tests(request: Request):
    return templates.TemplateResponse('gameon/templates/tests.jinja2', get_template_values(request))


@app.get('/gameon/getuser')
async def get_user(request: Request, db: Session = Depends(get_db)):
    user = get_or_create_user(request, db)
    return JSONResponse({
        'id': user.id,
        'gold': user.gold,
        'mute': user.mute,
        'volume': user.volume,
        'levels_unlocked': user.levels_unlocked,
        'difficulties_unlocked': user.difficulties_unlocked,
        'scores': [{'score': s.score, 'game_mode': s.game_mode} for s in user.scores],
        'achievements': [{'type': a.type} for a in user.achievements]
    })

@app.get('/gameon/savescore')
async def save_score(request: Request, score: int, game_mode: int, db: Session = Depends(get_db)):
    user = get_or_create_user(request, db)
    s = Score(user_id=user.id, score=score, game_mode=game_mode)
    db.add(s)
    db.commit()
    return 'success'

@app.get('/gameon/deleteallscores')
async def delete_all_scores(request: Request, db: Session = Depends(get_db)):
    user = get_or_create_user(request, db)
    for s in user.scores:
        db.delete(s)
    db.commit()
    return 'success'

@app.get('/gameon/saveachievement')
async def save_achievement(request: Request, type: int, db: Session = Depends(get_db)):
    user = get_or_create_user(request, db)
    a = Achievement(user_id=user.id, type=type)
    db.add(a)
    db.commit()
    return 'success'

@app.get('/gameon/isgold')
async def is_gold(request: Request, db: Session = Depends(get_db)):
    user = get_or_create_user(request, db)
    return 'success' if user.gold else ''

@app.get('/gameon/makegold')
async def make_gold(request: Request, reverse: bool = False, db: Session = Depends(get_db)):
    user = get_or_create_user(request, db)
    user.gold = 0 if reverse else 1
    db.commit()
    return 'success' if reverse else RedirectResponse(url='/')

@app.get('/gameon/savevolume')
async def save_volume(request: Request, volume: float, db: Session = Depends(get_db)):
    user = get_or_create_user(request, db)
    user.volume = volume
    db.commit()
    return 'success'

@app.get('/gameon/savemute')
async def save_mute(request: Request, mute: int, db: Session = Depends(get_db)):
    user = get_or_create_user(request, db)
    user.mute = mute
    db.commit()
    return 'success'

@app.get('/gameon/savelevelsunlocked')
async def save_levels_unlocked(request: Request, levels_unlocked: int, db: Session = Depends(get_db)):
    user = get_or_create_user(request, db)
    user.levels_unlocked = levels_unlocked
    db.commit()
    return 'success'

@app.get('/gameon/savedifficultiesunlocked')
async def save_difficulties_unlocked(request: Request, difficulties_unlocked: int, db: Session = Depends(get_db)):
    user = get_or_create_user(request, db)
    user.difficulties_unlocked = difficulties_unlocked
    db.commit()
    return 'success'

if __name__ == '__main__':
    import uvicorn
    uvicorn.run(app, host='0.0.0.0', port=8338)
