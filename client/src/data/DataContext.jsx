/**
 * Library data shared by every screen: tracks, albums, the account's library
 * (with likes) and playlists. One place to change them, so a like on the
 * album page shows on the library page too.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { apiJson, TOKEN_KEY } from '../api';

const DataContext = createContext(null);

export function DataProvider({ children }) {
  const [tracks, setTracks] = useState([]);
  const [albums, setAlbums] = useState([]);
  const [library, setLibrary] = useState(new Map());
  const [playlists, setPlaylists] = useState([]);
  const [stats, setStats] = useState(null);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState('');

  const refreshTracks = useCallback(async () => {
    const d = await apiJson('/api/tracks');
    setTracks(d.tracks);
    return d.tracks;
  }, []);

  const refreshLibrary = useCallback(async () => {
    const d = await apiJson('/api/library');
    setLibrary(new Map(d.tracks.map((x) => [x.track.id, { liked: x.liked, addedAt: x.addedAt, track: x.track }])));
  }, []);

  const refreshPlaylists = useCallback(async () => {
    const d = await apiJson('/api/playlists');
    setPlaylists(d.playlists);
  }, []);

  /** The account's listening record: totals and recent sessions with their rings. */
  const refreshStats = useCallback(async () => {
    try { setStats(await apiJson('/api/sessions/stats')); } catch { /* the record is optional; the rest still loads */ }
  }, []);

  const refreshAll = useCallback(async () => {
    try {
      void refreshStats();
      const [, a] = await Promise.all([refreshTracks(), apiJson('/api/albums'), refreshLibrary(), refreshPlaylists()]);
      setAlbums(a.albums);
      setError('');
    } catch (e) {
      setError(e.message);
    } finally {
      setLoaded(true);
    }
  }, [refreshTracks, refreshLibrary, refreshPlaylists, refreshStats]);

  // Load once when a token is already saved; the shell calls refreshAll after signing in.
  useEffect(() => {
    if (localStorage.getItem(TOKEN_KEY)) void refreshAll();
  }, [refreshAll]);

  const addToLibrary = useCallback(async (trackId) => {
    await apiJson(`/api/library/${trackId}`, { method: 'POST' });
    await refreshLibrary();
  }, [refreshLibrary]);

  const removeFromLibrary = useCallback(async (trackId) => {
    await apiJson(`/api/library/${trackId}`, { method: 'DELETE' });
    await refreshLibrary();
  }, [refreshLibrary]);

  const toggleLike = useCallback(async (trackId) => {
    const liked = !library.get(trackId)?.liked;
    // Show the change at once; the refresh confirms it.
    setLibrary((m) => {
      const next = new Map(m);
      const cur = next.get(trackId);
      next.set(trackId, { ...(cur || {}), liked });
      return next;
    });
    try {
      await apiJson(`/api/library/${trackId}/like`, { method: 'PUT', body: JSON.stringify({ liked }) });
    } finally {
      await refreshLibrary();
    }
  }, [library, refreshLibrary]);

  const createPlaylist = useCallback(async (name) => {
    const p = await apiJson('/api/playlists', { method: 'POST', body: JSON.stringify({ name }) });
    await refreshPlaylists();
    return p;
  }, [refreshPlaylists]);

  const addToPlaylist = useCallback(async (playlistId, trackId) => {
    await apiJson(`/api/playlists/${playlistId}/tracks`, { method: 'POST', body: JSON.stringify({ trackId }) });
    await refreshPlaylists();
  }, [refreshPlaylists]);

  const value = useMemo(() => ({
    tracks, albums, library, playlists, loaded, error, stats,
    refreshAll, refreshTracks, refreshLibrary, refreshPlaylists, refreshStats,
    addToLibrary, removeFromLibrary, toggleLike, createPlaylist, addToPlaylist,
  }), [tracks, albums, library, playlists, loaded, error, stats, refreshAll, refreshTracks, refreshLibrary, refreshPlaylists, refreshStats,
    addToLibrary, removeFromLibrary, toggleLike, createPlaylist, addToPlaylist]);

  return <DataContext.Provider value={value}>{children}</DataContext.Provider>;
}

export function useData() {
  const ctx = useContext(DataContext);
  if (!ctx) throw new Error('useData must be used inside DataProvider');
  return ctx;
}
