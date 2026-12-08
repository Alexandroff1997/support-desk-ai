import type { SVGProps } from 'react';

export type IconName =
  | 'rabbit'
  | 'chevron'
  | 'plus'
  | 'paperclip'
  | 'send'
  | 'arrowRight'
  | 'arrowLeft'
  | 'user'
  | 'headset'
  | 'chat'
  | 'home'
  | 'ticket'
  | 'users'
  | 'settings'
  | 'menu'
  | 'compose'
  | 'close'
  | 'orbit';

type IconProps = SVGProps<SVGSVGElement> & { name: IconName };

export function Icon({ name, ...props }: IconProps) {
  const common = {
    fill: 'none',
    stroke: 'currentColor',
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    strokeWidth: 1.45,
    viewBox: '0 0 24 24',
    'aria-hidden': true,
    focusable: false,
    ...props,
  };

  switch (name) {
    case 'rabbit':
      return (
        <svg {...common}>
          <path d="M6.7 12.7 5.1 4c-.4-2.8 2.6-3.6 3.5-.9l2.2 7.6a13 13 0 0 1 2.5 0l2-7.5c.8-2.7 3.9-2.1 3.5.6l-1.2 8.8c2.6 1.2 4 3 3.4 5.9-.6 3-4.1 4.3-9 4.3s-8.3-1.3-9-4.3c-.6-2.7.9-4.8 3.7-5.8Z" />
          <path d="M8.2 16.4h.1m7.4 0h.1m-5 2.1h2.4" />
        </svg>
      );
    case 'chevron':
      return <svg {...common}><path d="m4 9 8 7 8-7" /></svg>;
    case 'plus':
      return <svg {...common}><path d="M12 5v14M5 12h14" /></svg>;
    case 'paperclip':
      return <svg {...common}><path d="m20 12-8.2 8.2a5.7 5.7 0 0 1-8.1-8.1l9.1-9.2a3.9 3.9 0 0 1 5.6 5.5l-8.9 8.9a2 2 0 0 1-2.8-2.8l8.4-8.4" /></svg>;
    case 'send':
      return <svg {...common}><path d="m21 3-7.2 18-3.7-7.1L3 10.2 21 3Z" /><path d="m10.1 13.9 4.7-4.7" /></svg>;
    case 'arrowRight':
      return <svg {...common}><path d="M4 12h16m-7-7 7 7-7 7" /></svg>;
    case 'arrowLeft':
      return <svg {...common}><path d="M20 12H4m7 7-7-7 7-7" /></svg>;
    case 'user':
      return <svg {...common}><circle cx="12" cy="8" r="3.5" /><path d="M5 20a7 7 0 0 1 14 0" /></svg>;
    case 'headset':
      return <svg {...common}><path d="M4 13v-2a8 8 0 0 1 16 0v2" /><path d="M4 12h3v7H6a2 2 0 0 1-2-2v-5Zm16 0h-3v7h1a2 2 0 0 0 2-2v-5ZM17 20a5 5 0 0 1-4 2h-1" /></svg>;
    case 'chat':
      return <svg {...common}><path d="M21.5 10.7c0 4.6-4.2 8.1-9.6 8.1-1.4 0-2.6-.2-3.8-.6l-5.4 2 1.5-4.6a7.7 7.7 0 0 1-2-5C2.2 6.4 6.4 3 12 3s9.5 3.4 9.5 7.7Z" /></svg>;
    case 'home':
      return <svg {...common}><path d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1h-6v-7h-4v7H4a1 1 0 0 1-1-1V10Z" /></svg>;
    case 'ticket':
      return <svg {...common}><path d="M2 7V5a1.5 1.5 0 0 1 1.5-1.5h5L11 6h9a1.5 1.5 0 0 1 1.5 1.5v11a1.5 1.5 0 0 1-1.5 1.5H4a2 2 0 0 1-2-2V7Zm0 1h19" /></svg>;
    case 'users':
      return <svg {...common}><circle cx="9" cy="8" r="3" /><path d="M3 20a6 6 0 0 1 12 0m1-15a3 3 0 0 1 0 6m2 3a5 5 0 0 1 3 5" /></svg>;
    case 'settings':
      return <svg {...common}><circle cx="12" cy="12" r="3" /><path d="m19.4 15 .1.1a1.8 1.8 0 1 1-2.5 2.5l-.1-.1a1.8 1.8 0 0 0-3 .8v.2a1.8 1.8 0 1 1-3.6 0v-.2a1.8 1.8 0 0 0-3-.8l-.1.1a1.8 1.8 0 1 1-2.5-2.5l.1-.1a1.8 1.8 0 0 0-.8-3H4a1.8 1.8 0 1 1 0-3.6h.2a1.8 1.8 0 0 0 .8-3l-.1-.1a1.8 1.8 0 1 1 2.5-2.5l.1.1a1.8 1.8 0 0 0 3-.8V2a1.8 1.8 0 1 1 3.6 0v.2a1.8 1.8 0 0 0 3 .8l.1-.1a1.8 1.8 0 1 1 2.5 2.5l-.1.1a1.8 1.8 0 0 0 .8 3h.2a1.8 1.8 0 1 1 0 3.6h-.2a1.8 1.8 0 0 0-.8 3Z" /></svg>;
    case 'menu':
      return <svg {...common}><path d="M4 6h16M4 12h16M4 18h16" /></svg>;
    case 'compose':
      return <svg {...common}><path d="M12 4H5a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h13a2 2 0 0 0 2-2v-6M9 12l9-9 3 3-9 9-4 1Z" /></svg>;
    case 'close':
      return <svg {...common}><path d="m6 6 12 12M18 6 6 18" /></svg>;
    case 'orbit':
      return (
        <svg {...common} viewBox="0 0 48 36">
          <g transform="rotate(-23 24 18)">
            <ellipse cx="24" cy="18" rx="23" ry="10.5" />
            <ellipse cx="23" cy="18" rx="16" ry="12" transform="rotate(-14 23 18)" />
            <path d="m12 29-2 2M29 5l2-2" />
          </g>
        </svg>
      );
  }
}
