'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useAuth } from '@/context/AuthContext';
import ThemeToggle from './ThemeToggle';

export default function UserMenu() {
  const { user, logout } = useAuth();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setOpen(false);
        buttonRef.current?.focus();
      }
    }
    function onClick(e: MouseEvent) {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    }
    window.addEventListener('keydown', onKey);
    window.addEventListener('mousedown', onClick);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('mousedown', onClick);
    };
  }, [open]);

  if (!user) return null;

  return (
    <div className="user-menu" ref={rootRef}>
      <button
        ref={buttonRef}
        className="btn-secondary"
        style={{ padding: '6px 12px' }}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        {user.full_name.split(' ')[0]}
      </button>
      {open && (
        <div className="user-menu-panel" role="menu">
          <Link href="/profile" role="menuitem" onClick={() => setOpen(false)}>My profile</Link>
          <Link href="/profile/edit" role="menuitem" onClick={() => setOpen(false)}>Skills, gear, dates</Link>
          <Link href="/verify" role="menuitem" onClick={() => setOpen(false)}>Verify identity</Link>
          <Link href="/settings" role="menuitem" onClick={() => setOpen(false)}>Settings</Link>
          <Link href="/applications" role="menuitem" onClick={() => setOpen(false)}>My applications</Link>
          <button role="menuitem" onClick={() => { setOpen(false); logout(); }}>Log out</button>
          <div className="user-menu-theme">
            <p className="field-label">Theme</p>
            <ThemeToggle />
          </div>
        </div>
      )}
    </div>
  );
}
