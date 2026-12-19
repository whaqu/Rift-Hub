#!/usr/bin/env python3
"""Smoke test for the Rift Hub 2.0 server. Usage: python3 smoke.py [base_url]

Creates one throwaway player with a random nickname and random password, checks the rules,
then deletes the player again. Nothing is printed that could be used to sign in.
"""
import json, secrets, sys, time, urllib.request, urllib.error

BASE = (sys.argv[1] if len(sys.argv) > 1 else 'http://127.0.0.1:8080').rstrip('/')
results = []


def call(method, path, body=None, token=None, raw=None, ctype='application/json'):
    data = raw if raw is not None else (json.dumps(body).encode() if body is not None else None)
    req = urllib.request.Request(BASE + path, data=data, method=method)
    if data is not None:
        req.add_header('Content-Type', ctype)
    if token:
        req.add_header('Authorization', token)
    try:
        with urllib.request.urlopen(req, timeout=20) as r:
            text = r.read().decode('utf-8', 'replace')
            return r.status, (json.loads(text) if text[:1] in '{[' else text), r.headers
    except urllib.error.HTTPError as e:
        text = e.read().decode('utf-8', 'replace')
        try:
            return e.code, json.loads(text), e.headers
        except ValueError:
            return e.code, text, e.headers
    except Exception as e:  # connection refused and so on
        return 0, str(e), {}


def check(name, ok, detail=''):
    results.append(ok)
    print(('PASS ' if ok else 'FAIL ') + name + (f'  [{detail}]' if detail and not ok else ''))


def wait_for(label, fn, seconds):
    end = time.time() + seconds
    while time.time() < end:
        if fn():
            return True
        time.sleep(2)
    return False


up = wait_for('health', lambda: call('GET', '/api/health')[0] == 200, 90)
check('server answers /api/health', up)
if not up:
    print('SUMMARY FAIL (server never came up)')
    sys.exit(1)

has_collections = wait_for('collections', lambda: call('GET', '/api/collections/players/records?perPage=1')[0] != 404, 90)
check('players collection exists', has_collections)
check('games collection exists', call('GET', '/api/collections/games/records?perPage=1')[0] == 200)

name = 'smoke' + secrets.token_hex(4)
pw = secrets.token_urlsafe(16)

st, body, _ = call('POST', '/api/collections/players/records', {'username': name, 'password': pw, 'passwordConfirm': pw})
check('sign up with nickname and password only', st == 200, f'{st} {body}')
pid = body.get('id') if isinstance(body, dict) else None

st, body, _ = call('POST', '/api/collections/players/auth-with-password', {'identity': name, 'password': pw})
check('sign in with nickname', st == 200 and isinstance(body, dict) and 'token' in body, f'{st} {body}')
token = body.get('token') if isinstance(body, dict) else None
role = body.get('record', {}).get('role') if isinstance(body, dict) else None
check('new players are not developers', role == 'player', str(role))

st, _, _ = call('POST', '/api/collections/players/auth-with-password', {'identity': name, 'password': pw + 'x'})
check('wrong password is refused', st == 400, str(st))

st, _, _ = call('POST', '/api/collections/players/records', {'username': name.upper(), 'password': pw, 'passwordConfirm': pw})
check('nickname is unique ignoring case', st == 400, str(st))

st, _, _ = call('POST', '/api/collections/players/records', {'username': 'x', 'password': pw, 'passwordConfirm': pw})
check('too short nickname is refused', st == 400, str(st))

st, _, _ = call('POST', '/api/collections/players/records', {'username': 'Admin', 'password': pw, 'passwordConfirm': pw})
check('reserved nickname is refused', st == 400, str(st))

st, _, _ = call('POST', '/api/collections/players/records', {'username': name + 'z', 'password': pw, 'passwordConfirm': pw, 'role': 'developer'})
check('cannot sign up as developer', st in (400, 403), str(st))

st, _, _ = call('PATCH', f'/api/collections/players/records/{pid}', {'role': 'developer'}, token)
check('cannot promote yourself', st in (400, 403, 404), str(st))

st, body, _ = call('POST', '/api/collections/games/records', {'title': 't', 'kind': 'link', 'url': 'https://example.com'}, token)
check('a player cannot upload games', st in (400, 403), str(st))

st, _, _ = call('POST', '/api/collections/games/records', {'title': 't', 'kind': 'link', 'url': 'https://example.com'})
check('a guest cannot upload games', st in (400, 403), str(st))

big = b'0' * (3 * 1024 * 1024)
st, _, _ = call('POST', '/api/collections/games/records', raw=big, ctype='application/octet-stream', token=token)
check('a 3 MB request is not blocked by the web server', st != 413, str(st))

st, _, _ = call('GET', '/api/play/doesnotexist000/')
check('unknown hosted game is 404', st == 404, str(st))

st, _, _ = call('POST', '/api/hub/games/doesnotexist000/publish', token=token)
check('publish route requires a real game', st in (403, 404), str(st))

st, _, _ = call('DELETE', f'/api/collections/players/records/{pid}', token=token)
check('player can delete their own account', st == 204, str(st))

print('SUMMARY ' + ('PASS' if all(results) else 'FAIL') + f' ({sum(results)}/{len(results)})')
sys.exit(0 if all(results) else 1)
