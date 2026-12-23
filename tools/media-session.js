(function (root, factory) {
  const api = factory(root);
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.MusicMediaSession = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (root) {
  'use strict';

  const DEFAULT_SEEK_SECONDS = 10;

  const text = value => String(value == null ? '' : value).trim();

  function artworkUrl(value) {
    const raw = text(value);
    if (!raw) return '';
    try {
      const base = root && root.location && root.location.href;
      const url = base ? new URL(raw, base) : new URL(raw);
      return /^https?:$/.test(url.protocol) ? url.href : '';
    } catch (_) {
      return /^https?:\/\//i.test(raw) ? raw : '';
    }
  }

  function metadataFor(item, artwork) {
    if (!item) return null;
    const title = text(item.title);
    if (!title) return null;
    const data = {title};
    const artist = text(item.artist);
    const album = text(item.album);
    if (artist) data.artist = artist;
    if (album) data.album = album;
    const src = artworkUrl(artwork);
    if (src) data.artwork = [{src}];
    return data;
  }

  function inactive() {
    return {
      supported: false,
      track() {},
      sync() {},
      position() {},
      clear() {},
      destroy() {},
    };
  }

  function create(options) {
    options = options || {};
    const nav = options.navigator || (root && root.navigator);
    const session = nav && nav.mediaSession;
    if (!session) return inactive();

    const audio = options.audio;
    const actions = options.actions || {};
    const getItem = options.getItem || (() => null);
    const Metadata = options.MediaMetadata || (root && root.MediaMetadata);
    const listeners = [];
    let destroyed = false;

    const attempt = callback => {
      try { return callback(); } catch (_) { return undefined; }
    };

    function register(name, handler) {
      if (typeof handler !== 'function' || typeof session.setActionHandler !== 'function') return;
      attempt(() => session.setActionHandler(name, handler));
    }

    function invoke(name) {
      return details => {
        if (destroyed || typeof actions[name] !== 'function') return;
        attempt(() => actions[name](details));
      };
    }

    register('play', invoke('play'));
    register('pause', invoke('pause'));
    register('previoustrack', invoke('previous'));
    register('nexttrack', invoke('next'));
    register('stop', invoke('stop'));
    register('seekto', details => {
      if (destroyed || typeof actions.seekTo !== 'function') return;
      const position = Number(details && details.seekTime);
      if (!Number.isFinite(position)) return;
      attempt(() => actions.seekTo(position, !!(details && details.fastSeek)));
    });
    for (const name of ['seekbackward', 'seekforward']) {
      register(name, details => {
        if (destroyed || typeof actions.seekBy !== 'function') return;
        const requested = Number(details && details.seekOffset);
        const offset = Math.abs(Number.isFinite(requested) && requested > 0
          ? requested : DEFAULT_SEEK_SECONDS);
        attempt(() => actions.seekBy(name === 'seekbackward' ? -offset : offset));
      });
    }

    function setMetadata(item) {
      if (typeof Metadata !== 'function') return;
      const artwork = typeof options.getArtwork === 'function'
        ? attempt(() => options.getArtwork(item)) : '';
      const data = metadataFor(item || null, artwork);
      attempt(() => { session.metadata = data ? new Metadata(data) : null; });
    }

    function updatePosition() {
      if (destroyed || !audio || typeof session.setPositionState !== 'function') return;
      const item = getItem();
      const duration = Number(audio.duration);
      if (!item || !Number.isFinite(duration) || duration <= 0) {
        attempt(() => session.setPositionState());
        return;
      }
      const rawPosition = Number(audio.currentTime);
      const position = Math.min(Math.max(Number.isFinite(rawPosition) ? rawPosition : 0, 0), duration);
      const rawRate = Number(audio.playbackRate);
      const playbackRate = Number.isFinite(rawRate) && rawRate > 0 ? rawRate : 1;
      attempt(() => session.setPositionState({duration, playbackRate, position}));
    }

    function sync() {
      if (destroyed) return;
      const item = getItem();
      const state = !item ? 'none' : audio && audio.paused ? 'paused' : 'playing';
      attempt(() => { session.playbackState = state; });
      updatePosition();
    }

    function track(item) {
      if (destroyed) return;
      setMetadata(item || getItem());
      sync();
    }

    function clear() {
      if (destroyed) return;
      setMetadata(null);
      attempt(() => { session.playbackState = 'none'; });
      if (audio && typeof session.setPositionState === 'function') {
        attempt(() => session.setPositionState());
      }
    }

    if (audio && typeof audio.addEventListener === 'function') {
      for (const event of ['play', 'playing', 'pause', 'loadedmetadata', 'durationchange',
        'ratechange', 'seeked', 'ended']) {
        const listener = () => sync();
        listeners.push([event, listener]);
        audio.addEventListener(event, listener);
      }
    }

    function destroy() {
      if (destroyed) return;
      destroyed = true;
      for (const [event, listener] of listeners) {
        attempt(() => audio.removeEventListener(event, listener));
      }
      listeners.length = 0;
      if (typeof session.setActionHandler !== 'function') return;
      for (const name of ['play', 'pause', 'previoustrack', 'nexttrack', 'stop',
        'seekbackward', 'seekforward', 'seekto']) {
        attempt(() => session.setActionHandler(name, null));
      }
    }

    return {supported: true, track, sync, position: updatePosition, clear, destroy};
  }

  return {DEFAULT_SEEK_SECONDS, artworkUrl, metadataFor, create};
});
