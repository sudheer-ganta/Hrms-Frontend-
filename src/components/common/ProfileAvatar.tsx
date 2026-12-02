import React, { useEffect, useState } from 'react';
import { Camera, Pencil, X } from 'lucide-react';
import { api } from '../../services/api';
import { errorMessage } from '../../lib/apiError';

/** Netflix-style profile avatars: a character on a coloured tile. The picture lives in the database (employee extras); this browser keeps a copy so it shows instantly. */
export type AvatarGroup = 'Animals' | 'Heroes & villains' | 'Fantasy' | 'Fun & space';

export const AVATARS: { id: string; emoji: string; bg: string; group: AvatarGroup }[] = [
  { id: 'fox', emoji: '🦊', bg: 'from-orange-400 to-rose-500', group: 'Animals' },
  { id: 'panda', emoji: '🐼', bg: 'from-slate-500 to-slate-800', group: 'Animals' },
  { id: 'lion', emoji: '🦁', bg: 'from-amber-400 to-orange-600', group: 'Animals' },
  { id: 'koala', emoji: '🐨', bg: 'from-sky-400 to-indigo-600', group: 'Animals' },
  { id: 'tiger', emoji: '🐯', bg: 'from-yellow-400 to-red-500', group: 'Animals' },
  { id: 'frog', emoji: '🐸', bg: 'from-lime-400 to-emerald-600', group: 'Animals' },
  { id: 'owl', emoji: '🦉', bg: 'from-amber-700 to-stone-800', group: 'Animals' },
  { id: 'penguin', emoji: '🐧', bg: 'from-cyan-400 to-blue-700', group: 'Animals' },
  { id: 'octopus', emoji: '🐙', bg: 'from-fuchsia-400 to-violet-700', group: 'Animals' },
  { id: 'cat', emoji: '🐱', bg: 'from-violet-400 to-pink-600', group: 'Animals' },
  { id: 'dino', emoji: '🦖', bg: 'from-green-400 to-teal-700', group: 'Animals' },
  { id: 'wolf', emoji: '🐺', bg: 'from-slate-400 to-indigo-800', group: 'Animals' },

  { id: 'hero', emoji: '🦸', bg: 'from-red-500 to-blue-700', group: 'Heroes & villains' },
  { id: 'heroine', emoji: '🦸‍♀️', bg: 'from-pink-500 to-purple-700', group: 'Heroes & villains' },
  { id: 'villain', emoji: '🦹', bg: 'from-purple-700 to-slate-900', group: 'Heroes & villains' },
  { id: 'ninja', emoji: '🥷', bg: 'from-zinc-600 to-black', group: 'Heroes & villains' },
  { id: 'detective', emoji: '🕵️', bg: 'from-stone-500 to-amber-800', group: 'Heroes & villains' },
  { id: 'cowboy', emoji: '🤠', bg: 'from-amber-500 to-orange-800', group: 'Heroes & villains' },
  { id: 'pirate', emoji: '🏴‍☠️', bg: 'from-slate-700 to-red-800', group: 'Heroes & villains' },
  { id: 'knight', emoji: '🛡️', bg: 'from-sky-500 to-slate-700', group: 'Heroes & villains' },
  { id: 'lightning', emoji: '⚡', bg: 'from-yellow-300 to-blue-600', group: 'Heroes & villains' },
  { id: 'fire', emoji: '🔥', bg: 'from-yellow-400 to-red-600', group: 'Heroes & villains' },

  { id: 'wizard', emoji: '🧙', bg: 'from-indigo-500 to-purple-800', group: 'Fantasy' },
  { id: 'unicorn', emoji: '🦄', bg: 'from-pink-400 to-purple-600', group: 'Fantasy' },
  { id: 'dragon', emoji: '🐉', bg: 'from-emerald-500 to-red-700', group: 'Fantasy' },
  { id: 'fairy', emoji: '🧚', bg: 'from-teal-300 to-pink-500', group: 'Fantasy' },
  { id: 'mermaid', emoji: '🧜', bg: 'from-cyan-300 to-blue-600', group: 'Fantasy' },
  { id: 'genie', emoji: '🧞', bg: 'from-blue-500 to-fuchsia-600', group: 'Fantasy' },
  { id: 'vampire', emoji: '🧛', bg: 'from-red-700 to-slate-900', group: 'Fantasy' },
  { id: 'prince', emoji: '🤴', bg: 'from-amber-400 to-rose-600', group: 'Fantasy' },
  { id: 'princess', emoji: '👸', bg: 'from-rose-300 to-violet-600', group: 'Fantasy' },
  { id: 'ghost', emoji: '👻', bg: 'from-slate-300 to-indigo-700', group: 'Fantasy' },

  { id: 'robot', emoji: '🤖', bg: 'from-teal-400 to-cyan-700', group: 'Fun & space' },
  { id: 'astronaut', emoji: '🧑‍🚀', bg: 'from-indigo-500 to-slate-900', group: 'Fun & space' },
  { id: 'rocket', emoji: '🚀', bg: 'from-rose-500 to-indigo-700', group: 'Fun & space' },
  { id: 'alien', emoji: '👽', bg: 'from-lime-400 to-green-800', group: 'Fun & space' },
  { id: 'cool', emoji: '😎', bg: 'from-yellow-300 to-orange-500', group: 'Fun & space' },
  { id: 'party', emoji: '🥳', bg: 'from-fuchsia-400 to-orange-500', group: 'Fun & space' },
  { id: 'clown', emoji: '🤡', bg: 'from-red-400 to-blue-600', group: 'Fun & space' },
  { id: 'popcorn', emoji: '🍿', bg: 'from-red-500 to-yellow-400', group: 'Fun & space' },
  { id: 'clapper', emoji: '🎬', bg: 'from-zinc-700 to-zinc-950', group: 'Fun & space' },
  { id: 'guitar', emoji: '🎸', bg: 'from-orange-500 to-purple-700', group: 'Fun & space' },
];

const AVATAR_GROUPS: AvatarGroup[] = ['Animals', 'Heroes & villains', 'Fantasy', 'Fun & space'];

/** An uploaded photo is stored as a small square JPEG data URL. Anything else in storage is ignored. */
const isPhoto = (v: string | null): v is string => !!v && /^data:image\/(jpeg|png|webp);base64,/.test(v);

const PHOTO_SIZE = 192;
const MAX_UPLOAD_BYTES = 8 * 1024 * 1024;

/** Centre-crops the picked image to a square and shrinks it, so storage stays small. */
const fileToSquarePhoto = (file: File): Promise<string> =>
  new Promise((resolve, reject) => {
    if (!/^image\/(jpeg|png|webp)$/.test(file.type)) { reject(new Error('Please choose a JPG, PNG or WebP image.')); return; }
    if (file.size > MAX_UPLOAD_BYTES) { reject(new Error('That image is too large. Please choose one under 8 MB.')); return; }
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      const side = Math.min(img.naturalWidth, img.naturalHeight);
      const canvas = document.createElement('canvas');
      canvas.width = PHOTO_SIZE;
      canvas.height = PHOTO_SIZE;
      const ctx = canvas.getContext('2d');
      if (!ctx) { reject(new Error('Could not read that image.')); return; }
      ctx.drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, 0, 0, PHOTO_SIZE, PHOTO_SIZE);
      resolve(canvas.toDataURL('image/jpeg', 0.85));
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Could not read that image.')); };
    img.src = url;
  });

const key = (empCode: string) => `hrms-avatar:${empCode}`;
const migratedKey = (empCode: string) => `hrms-avatar-synced:${empCode}`;
const CHANGED = 'hrms-avatar-changed';

const readLocal = (empCode: string): string | null => {
  try { return localStorage.getItem(key(empCode)); } catch { return null; }
};
const writeLocal = (empCode: string, value: string | null) => {
  try { if (value) localStorage.setItem(key(empCode), value); else localStorage.removeItem(key(empCode)); } catch { /* storage blocked */ }
};
const wasMigrated = (empCode: string): boolean => {
  try { return localStorage.getItem(migratedKey(empCode)) === '1'; } catch { return true; }
};
const markMigrated = (empCode: string) => {
  try { localStorage.setItem(migratedKey(empCode), '1'); } catch { /* storage blocked */ }
};

/** One value for the tile: an uploaded picture (data URL), a character id, or null. */
const toPicture = (choice: string | null): { photo?: string | null; avatar?: string | null } =>
  isPhoto(choice) ? { photo: choice } : choice ? { avatar: choice } : { photo: null, avatar: null };

/**
 * The employee's picture. The database is the truth: it is loaded when the card opens and every change is saved there.
 * A choice made before this existed (kept only in this browser) is sent up once, then the database wins.
 * Returns [choice, save]; save rejects if the server refuses, so the caller can say so.
 */
export const useAvatarChoice = (empCode: string): [string | null, (value: string | null) => Promise<void>] => {
  const [choice, setChoice] = useState<string | null>(() => readLocal(empCode));
  useEffect(() => {
    setChoice(readLocal(empCode));
    const onChange = () => setChoice(readLocal(empCode));
    window.addEventListener(CHANGED, onChange);
    return () => window.removeEventListener(CHANGED, onChange);
  }, [empCode]);

  useEffect(() => {
    if (!empCode) return;
    let cancelled = false;
    api.getEmployeeExtras(empCode).then(async (extras) => {
      if (cancelled) return;
      const server = extras.photo ?? extras.avatar ?? null;
      const local = readLocal(empCode);
      if (!server && local && !wasMigrated(empCode)) {
        // First time with the database: keep what the person already picked on this computer.
        try { await api.setEmployeePicture(empCode, toPicture(local)); } catch { return; }
        markMigrated(empCode);
        return;
      }
      markMigrated(empCode);
      if (server !== local) { writeLocal(empCode, server); setChoice(server); window.dispatchEvent(new Event(CHANGED)); }
    }).catch(() => { /* offline or not allowed: keep showing the local copy */ });
    return () => { cancelled = true; };
  }, [empCode]);

  const save = async (value: string | null) => {
    await api.setEmployeePicture(empCode, toPicture(value));
    markMigrated(empCode);
    writeLocal(empCode, value);
    setChoice(value);
    window.dispatchEvent(new Event(CHANGED));
  };
  return [choice, save];
};

interface ProfileAvatarProps {
  empCode: string;
  name?: string;
  /** Tailwind size + radius classes for the tile. */
  className?: string;
  /** Plain-letter style used when no avatar is chosen. */
  fallbackClassName?: string;
  editable?: boolean;
}

export const ProfileAvatar: React.FC<ProfileAvatarProps> = ({
  empCode,
  name,
  className = 'w-16 h-16 rounded-2xl text-2xl',
  fallbackClassName = 'bg-white/10 border border-white/20 text-white font-extrabold',
  editable = true,
}) => {
  const [choice, save] = useAvatarChoice(empCode);
  const [open, setOpen] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const photo = isPhoto(choice) ? choice : null;
  const avatar = photo ? undefined : AVATARS.find((a) => a.id === choice);

  const pick = async (value: string | null) => {
    try {
      setPhotoError(null);
      await save(value);
      setOpen(false);
    } catch (err) {
      setPhotoError(errorMessage(err, 'Could not save your picture. Please try again.'));
    }
  };

  const onPickPhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setPhotoError(null);
    let prepared: string;
    try {
      prepared = await fileToSquarePhoto(file);
    } catch (err) {
      setPhotoError(err instanceof Error ? err.message : 'Could not use that image.');
      return;
    }
    await pick(prepared);
  };
  const initial = name ? name.charAt(0).toUpperCase() : 'E';

  const tile = photo ? (
    <img src={photo} alt="Your photo" className={`${className} object-cover shrink-0 shadow-md`} />
  ) : (
    <div className={`${className} flex items-center justify-center shrink-0 ${avatar ? `bg-gradient-to-br ${avatar.bg} shadow-md` : fallbackClassName}`}>
      {avatar ? <span role="img" aria-label="Your avatar">{avatar.emoji}</span> : initial}
    </div>
  );

  if (!editable) return tile;
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="relative group shrink-0 rounded-2xl focus:outline-none focus-visible:ring-2 focus-visible:ring-white/70" title="Change your avatar" aria-label="Change your avatar">
        {tile}
        <span className="absolute -bottom-1 -right-1 w-6 h-6 rounded-full bg-white text-[#011638] shadow flex items-center justify-center opacity-90 group-hover:opacity-100">
          <Pencil className="w-3 h-3" />
        </span>
      </button>

      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4" role="dialog" aria-modal="true" aria-label="Choose your avatar" onClick={() => setOpen(false)}>
          <div className="bg-white text-slate-900 rounded-2xl max-w-lg w-full p-6 shadow-2xl space-y-4" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <h2 className="text-base font-heading font-bold">Your profile picture</h2>
              <button type="button" onClick={() => setOpen(false)} className="p-1 text-slate-400 hover:text-slate-700" aria-label="Close"><X className="w-4 h-4" /></button>
            </div>
            <div className="flex items-center gap-4 p-3 rounded-2xl border border-dashed border-slate-300 bg-slate-50">
              {photo ? <img src={photo} alt="" className="w-14 h-14 rounded-xl object-cover" /> : <div className="w-14 h-14 rounded-xl bg-slate-200 text-slate-400 flex items-center justify-center"><Camera className="w-6 h-6" /></div>}
              <div className="flex-1 min-w-0">
                <p className="text-sm font-semibold text-slate-800">{photo ? 'Your photo' : 'Add your own photo'}</p>
                <p className="text-xs text-slate-500">JPG, PNG or WebP. It is cropped to a square.</p>
              </div>
              <label className="px-3.5 py-2 bg-[#1184b0] hover:bg-[#0d6c92] text-white text-xs font-bold rounded-xl cursor-pointer shrink-0">
                {photo ? 'Change' : 'Upload'}
                <input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={(e) => void onPickPhoto(e)} />
              </label>
            </div>
            {photoError && <p className="text-xs font-semibold text-rose-600">{photoError}</p>}
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400 -mb-1">Or pick a character</p>
            <div className="max-h-[45vh] overflow-y-auto pr-1 space-y-4">
              {AVATAR_GROUPS.map((group) => (
                <div key={group}>
                  <h3 className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-2">{group}</h3>
                  <div className="grid grid-cols-4 sm:grid-cols-5 gap-3">
                    {AVATARS.filter((a) => a.group === group).map((a) => (
                      <button
                        key={a.id}
                        type="button"
                        onClick={() => { void pick(a.id); }}
                        aria-label={a.id}
                        aria-pressed={a.id === choice}
                        className={`aspect-square rounded-2xl bg-gradient-to-br ${a.bg} flex items-center justify-center text-3xl shadow-sm transition-transform hover:scale-105 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1184b0] ${a.id === choice ? 'ring-4 ring-[#1184b0] ring-offset-2' : ''}`}
                      >
                        {a.emoji}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
            <div className="flex justify-between items-center pt-1">
              <button type="button" onClick={() => { void pick(null); }} className="text-xs font-bold text-slate-500 hover:text-slate-800">Remove picture, use my initial</button>
              <button type="button" onClick={() => setOpen(false)} className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold rounded-xl">Close</button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
