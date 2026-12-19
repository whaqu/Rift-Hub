/// <reference path="../pb_data/types.d.ts" />
/**
 * Rift Hub 2.0: accounts (nickname + password) and developer game uploads.
 * Each handler runs in its own scope, so shared code is loaded with require() inside the handler.
 */

// Create the collections before the server starts taking requests.
onServe((e) => {
  try {
    const lib = require(`${__hooks}/lib.js`)
    lib.ensureCollections(e.app, Collection)
  } catch (err) {
    console.log('[rift-hub] collection setup failed: ' + err)
  }
  return e.next()
})

// Sign up: nickname rules, role is always "player" (only the site owner promotes developers).
onRecordCreateRequest((e) => {
  const lib = require(`${__hooks}/lib.js`)
  if (!lib.validNickname(e.record.getString('username'))) {
    throw new BadRequestError('Use 2 to 16 letters, numbers or underscores for your nickname.')
  }
  e.record.set('role', 'player')
  if (!e.record.getString('email')) {
    e.record.set('email', lib.syntheticEmail($security.randomStringWithAlphabet(12, 'abcdefghijklmnopqrstuvwxyz0123456789')))
  }
  return e.next()
}, 'players')

// Upload a game: always starts as "pending" and owned by the uploader.
onRecordCreateRequest((e) => {
  const lib = require(`${__hooks}/lib.js`)
  if (!e.auth) throw new ForbiddenError('Sign in first.')
  const kind = e.record.getString('kind')
  if (kind === 'zip') {
    if (e.findUploadedFiles('bundle').length !== 1) throw new BadRequestError('Attach one .zip file.')
    e.record.set('url', '')
  } else if (kind === 'link') {
    const url = lib.safeHttpUrl(e.record.getString('url'))
    if (!url) throw new BadRequestError('Enter a link that starts with https:// or http://.')
    e.record.set('url', url)
  } else {
    throw new BadRequestError('Pick a game type.')
  }
  e.record.set('tags', lib.cleanTags(e.record.getString('tags')).join(', '))
  e.record.set('owner', e.auth.id)
  e.record.set('author', e.auth.getString('username'))
  e.record.set('status', 'pending')
  e.record.set('entry', 'index.html')
  return e.next()
}, 'games')

// Publish: unpack the zip (or accept the link) and make the game visible.
routerAdd('POST', '/api/hub/games/{id}/publish', (e) => {
  const lib = require(`${__hooks}/lib.js`)
  let rec
  try {
    rec = e.app.findRecordById('games', e.request.pathValue('id'))
  } catch (err) {
    throw new NotFoundError('Game not found.')
  }
  if (rec.getString('owner') !== e.auth.id) throw new ForbiddenError('This game belongs to someone else.')

  if (rec.getString('kind') === 'zip') {
    const name = rec.getString('bundle')
    if (!name) throw new BadRequestError('The zip file is missing.')
    const src = `${e.app.dataDir()}/storage/${rec.baseFilesPath()}/${name}`
    const dest = `${e.app.dataDir()}/games/${rec.id}`
    let out = ''
    try {
      out = String(toString($os.cmd('sh', '-c', lib.UNZIP_SCRIPT, 'sh', src, dest).output())).trim()
    } catch (err) {
      throw new BadRequestError('Could not unpack the zip.')
    }
    if (out !== 'OK') throw new BadRequestError(out.indexOf('ERR:') === 0 ? out.slice(4) : 'Could not unpack the zip.')
  }
  rec.set('status', 'live')
  e.app.save(rec)
  return e.json(200, { id: rec.id, status: 'live' })
}, $apis.requireAuth('players'))

// Hosted games are served through here so every file carries the sandbox header.
routerAdd('GET', '/api/play/{id}/{path...}', (e) => {
  const lib = require(`${__hooks}/lib.js`)
  let rec
  try {
    rec = e.app.findRecordById('games', e.request.pathValue('id'))
  } catch (err) {
    throw new NotFoundError('Game not found.')
  }
  if (rec.getString('status') !== 'live' || rec.getString('kind') !== 'zip') throw new NotFoundError('Game not found.')
  const rel = lib.safeRelPath(e.request.pathValue('path'), rec.getString('entry'))
  if (!rel) throw new NotFoundError('File not found.')
  const h = e.response.header()
  h.set('Content-Security-Policy', lib.PLAY_CSP)
  h.set('X-Content-Type-Options', 'nosniff')
  h.set('Referrer-Policy', 'no-referrer')
  h.set('Cache-Control', 'no-cache')
  return e.fileFS($os.dirFS(`${e.app.dataDir()}/games/${rec.id}`), rel)
})

// Deleting a game removes its unpacked files too.
onRecordAfterDeleteSuccess((e) => {
  try {
    $os.removeAll(`${e.app.dataDir()}/games/${e.record.id}`)
  } catch (err) {
    console.log('[rift-hub] cleanup failed: ' + err)
  }
  return e.next()
}, 'games')
