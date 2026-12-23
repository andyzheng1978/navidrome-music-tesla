const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const MediaSession = require('../tools/media-session.js');

const html = fs.readFileSync(path.join(__dirname, '../index.html'), 'utf8');

function fakeAudio() {
  const listeners = new Map();
  return {
    paused:true, duration:180, currentTime:12, playbackRate:1,
    addEventListener(name, callback) {
      if (!listeners.has(name)) listeners.set(name, []);
      listeners.get(name).push(callback);
    },
    removeEventListener(name, callback) {
      listeners.set(name, (listeners.get(name) || []).filter(item => item !== callback));
    },
    dispatch(name) { for (const callback of listeners.get(name) || []) callback({type:name}); },
  };
}

function setup(options = {}) {
  const handlers = new Map(), calls = [], positions = [], metadata = [];
  class FakeMetadata { constructor(data) { Object.assign(this, data); metadata.push(this); } }
  const session = {
    metadata:null, playbackState:'none',
    setActionHandler(name, handler) {
      if (options.rejectAction === name) throw new Error('unsupported');
      handlers.set(name, handler);
    },
    setPositionState(state) { positions.push(state); this.positionState = state; },
  };
  const audio = fakeAudio();
  let item = {title:' 告白气球 ', artist:' 周杰伦 ', album:' 周杰伦的床边故事 '};
  const controller = MediaSession.create({
    navigator:{mediaSession:session}, MediaMetadata:FakeMetadata, audio,
    getItem:() => item,
    getArtwork:() => 'https://music.example.test/rest/getCoverArt?id=42&size=512',
    actions:{
      play:() => calls.push(['play']),
      pause:() => calls.push(['pause']),
      stop:() => calls.push(['stop']),
      previous:() => calls.push(['previous']),
      next:() => calls.push(['next']),
      seekTo:(position, fast) => calls.push(['seekTo', position, fast]),
      seekBy:offset => calls.push(['seekBy', offset]),
    },
  });
  return {audio, session, handlers, calls, positions, metadata, controller, setItem:value => { item = value; }};
}

test('metadata keeps track text and adds only usable artwork URLs', () => {
  assert.deepEqual(MediaSession.metadataFor(
    {title:' 告白气球 ', artist:' 周杰伦 ', album:' 周杰伦的床边故事 '},
    'https://music.example.test/rest/getCoverArt?id=42&size=512',
  ), {
    title:'告白气球', artist:'周杰伦', album:'周杰伦的床边故事',
    artwork:[{src:'https://music.example.test/rest/getCoverArt?id=42&size=512'}],
  });
  assert.deepEqual(MediaSession.metadataFor({title:'Instrumental'}, 'javascript:alert(1)'), {title:'Instrumental'});
  assert.equal(MediaSession.metadataFor({title:'   '}, 'https://music.example.test/a.jpg'), null);
  assert.equal(MediaSession.metadataFor(null, ''), null);
  assert.equal(MediaSession.artworkUrl('data:image/png;base64,AAAA'), '');
});

test('missing Media Session support is a silent no-op', () => {
  const controller = MediaSession.create({navigator:{}, audio:fakeAudio(), getItem:() => null});
  assert.equal(controller.supported, false);
  for (const method of ['track', 'sync', 'position', 'clear', 'destroy']) {
    assert.doesNotThrow(() => controller[method]());
  }
});

test('hardware actions delegate to the existing player and preserve their offsets', () => {
  const {handlers, calls} = setup();
  for (const name of ['play', 'pause', 'stop', 'previoustrack', 'nexttrack',
    'seekto', 'seekbackward', 'seekforward']) {
    assert.equal(typeof handlers.get(name), 'function', name);
  }
  handlers.get('play')();
  handlers.get('pause')();
  handlers.get('stop')();
  handlers.get('previoustrack')();
  handlers.get('nexttrack')();
  handlers.get('seekto')({seekTime:42.5, fastSeek:true});
  handlers.get('seekto')({seekTime:'not-a-number'});
  handlers.get('seekbackward')({seekOffset:15});
  handlers.get('seekforward')({seekOffset:-9});
  handlers.get('seekforward')({});
  assert.deepEqual(calls, [
    ['play'], ['pause'], ['stop'], ['previous'], ['next'],
    ['seekTo', 42.5, true], ['seekBy', -15], ['seekBy', 10], ['seekBy', 10],
  ]);
});

test('track metadata, playback state and position follow the shared audio element', () => {
  const {audio, session, metadata, positions, controller} = setup();
  controller.track(null);
  assert.equal(metadata.length, 1);
  assert.deepEqual({...metadata[0]}, {
    title:'告白气球', artist:'周杰伦', album:'周杰伦的床边故事',
    artwork:[{src:'https://music.example.test/rest/getCoverArt?id=42&size=512'}],
  });
  assert.equal(session.metadata, metadata[0]);
  assert.equal(session.playbackState, 'paused');
  assert.deepEqual(positions.at(-1), {duration:180, playbackRate:1, position:12});

  audio.paused = false;
  audio.currentTime = 77;
  audio.dispatch('play');
  assert.equal(session.playbackState, 'playing');
  assert.deepEqual(positions.at(-1), {duration:180, playbackRate:1, position:77});

  audio.currentTime = 200;
  audio.dispatch('seeked');
  assert.deepEqual(positions.at(-1), {duration:180, playbackRate:1, position:180});

  audio.duration = Infinity;
  audio.dispatch('durationchange');
  assert.equal(positions.at(-1), undefined);
});

test('an unsupported action does not prevent the remaining controls from registering', () => {
  const {handlers} = setup({rejectAction:'seekbackward'});
  assert.equal(handlers.has('seekbackward'), false);
  assert.equal(typeof handlers.get('seekforward'), 'function');
  assert.equal(typeof handlers.get('nexttrack'), 'function');
});

test('clearing a connection removes stale system metadata and controls', () => {
  const {audio, session, handlers, controller, setItem} = setup();
  controller.track(null);
  assert(session.metadata);
  setItem(null);
  controller.clear();
  assert.equal(session.metadata, null);
  assert.equal(session.playbackState, 'none');
  assert.equal(session.positionState, undefined);

  controller.destroy();
  assert.equal(handlers.get('nexttrack'), null);
  audio.paused = false;
  audio.dispatch('play');
  assert.equal(session.playbackState, 'none');
});

test('the delivered single-file HTML embeds the helper verbatim and wires it to one audio element', () => {
  const embedded = html.split('/* BEGIN SHARED MEDIA SESSION */')[1]
    .split('/* END SHARED MEDIA SESSION */')[0].trimEnd().trim();
  assert.equal(embedded, fs.readFileSync(path.join(__dirname, '../tools/media-session.js'), 'utf8').trimEnd().trim());
  assert.equal((html.match(/const audio = new Audio\(\);/g) || []).length, 1);
  assert.match(html, /const deviceMedia = typeof MusicMediaSession !== 'undefined'/);
  assert.match(html, /if \(deviceMedia\) deviceMedia\.track\(it\);/);
  assert.match(html, /if \(deviceMedia\) deviceMedia\.clear\(\);/);
  assert.doesNotMatch(html, /getArtwork:\s*it\s*=>\s*coverOf/);
  assert.doesNotMatch(html, /<script[^>]+\bsrc=/i);
});
