/** Iconite de platforme (lucide nu mai are logo-uri de branduri). */
type P = { className?: string };

export function GoogleIcon({ className }: P) {
  return (
    <svg viewBox="0 0 48 48" className={className} aria-hidden>
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
      <path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
    </svg>
  );
}

export function FacebookIcon({ className }: P) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden>
      <circle cx="12" cy="12" r="12" fill="#1877F2" />
      <path fill="#fff" d="M15.1 15.5 15.6 12.4h-3v-2c0-.9.4-1.7 1.8-1.7h1.4V6.1s-1.3-.2-2.5-.2c-2.5 0-4.2 1.5-4.2 4.3v2.3H6.4v3.1h2.7V24a11 11 0 0 0 3.4 0v-8.5z" />
    </svg>
  );
}

export function InstagramIcon({ className }: P) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden>
      <defs>
        <radialGradient id="ig-g" cx="30%" cy="107%" r="150%">
          <stop offset="0" stopColor="#fdf497" />
          <stop offset=".1" stopColor="#fdf497" />
          <stop offset=".5" stopColor="#fd5949" />
          <stop offset=".68" stopColor="#d6249f" />
          <stop offset="1" stopColor="#285AEB" />
        </radialGradient>
      </defs>
      <rect width="24" height="24" rx="6" fill="url(#ig-g)" />
      <rect x="5.5" y="5.5" width="13" height="13" rx="4" fill="none" stroke="#fff" strokeWidth="1.6" />
      <circle cx="12" cy="12" r="3.1" fill="none" stroke="#fff" strokeWidth="1.6" />
      <circle cx="16.3" cy="7.7" r=".9" fill="#fff" />
    </svg>
  );
}

export function TikTokIcon({ className }: P) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden>
      <path fill="#25F4EE" d="M9.4 9.9v-.8a6 6 0 0 0-.8-.1 6.1 6.1 0 0 0-3.4 11.2 6.1 6.1 0 0 1 4.2-10.3z" />
      <path fill="#25F4EE" d="M9.6 18.8a2.8 2.8 0 0 0 2.8-2.7V2.6h2.4a4.6 4.6 0 0 1-.1-.9h-3.3v13.5A2.8 2.8 0 0 1 8.6 18a2.8 2.8 0 0 1-1.3-.3 2.8 2.8 0 0 0 2.3 1.1zM19.3 7.2v-.8a4.6 4.6 0 0 1-2.5-.7 4.6 4.6 0 0 0 2.5 1.5z" />
      <path fill="#FE2C55" d="M16.8 5.7a4.6 4.6 0 0 1-1.1-3h-.9a4.6 4.6 0 0 0 2 3zM8.6 12.3A2.8 2.8 0 0 0 7.3 17.6a2.8 2.8 0 0 1 3.1-4.4V9.9a6 6 0 0 0-.8-.1h-.2v2.6a2.8 2.8 0 0 0-.8-.1z" />
      <path fill="#FE2C55" d="M19.3 7.2v2.6a7.9 7.9 0 0 1-4.6-1.5v6.8a6.1 6.1 0 0 1-9.5 5 6.1 6.1 0 0 0 10.5-4.2V9.1a7.9 7.9 0 0 0 4.6 1.5V7.3a4.6 4.6 0 0 1-1-.1z" />
      <path fill="#fff" d="M14.7 15.1V8.3a7.9 7.9 0 0 0 4.6 1.5V7.2a4.6 4.6 0 0 1-2.5-1.5 4.6 4.6 0 0 1-2-3h-2.4v13.5a2.8 2.8 0 0 1-5.1 1.5 2.8 2.8 0 0 1 3.1-4.6V9.9a6.1 6.1 0 0 0-4.2 10.3 6.1 6.1 0 0 0 8.5-5.1z" />
    </svg>
  );
}

export function YouTubeIcon({ className }: P) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden>
      <rect x="1" y="4.5" width="22" height="15" rx="4.5" fill="#FF0000" />
      <path fill="#fff" d="M10 8.8v6.4l5.5-3.2z" />
    </svg>
  );
}
