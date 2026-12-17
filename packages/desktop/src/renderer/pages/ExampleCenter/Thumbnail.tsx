import React from 'react';
export default function Thumbnail({ web }: { web: boolean }) {
  return (
    <svg viewBox='0 0 360 200' aria-hidden='true' width='100%' height='100%'>
      <rect width='360' height='200' fill='currentColor' opacity='.07' />
      <rect x='52' y='38' width={web ? 112 : 250} height='126' rx='9' fill='var(--bg-base)' />
      {web ? (
        <>
          <rect x='194' y='60' width='114' height='104' rx='9' fill='var(--bg-base)' opacity='.85' />
          <path
            d='M72 62h70M72 78h64M72 94h76M72 110h54M72 126h70M212 84h74M212 104h62M212 124h76'
            fill='none'
            stroke='currentColor'
            strokeWidth='4'
            opacity='.28'
          />
          <path d='M169 98h19m-7-7 8 7-8 7' fill='none' stroke='currentColor' strokeWidth='2' />
        </>
      ) : (
        <>
          <rect x='52' y='38' width='54' height='126' rx='9' fill='currentColor' opacity='.035' />
          <path
            d='m68 62 9-12 10 12M65 84h30M65 96h24M126 60h75M126 76h136M142 102h112M126 128h125M126 140h95'
            fill='none'
            stroke='currentColor'
            strokeWidth='4'
            opacity='.3'
          />
          <rect x='126' y='89' width='145' height='25' rx='5' fill='currentColor' opacity='.06' />
        </>
      )}
    </svg>
  );
}
