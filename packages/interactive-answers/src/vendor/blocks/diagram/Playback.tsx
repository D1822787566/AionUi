import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Button, Select } from '@arco-design/web-react';
import type { DiagramPlaybackStep } from '../../spec.ts';
import { t } from '../../i18n/runtime.ts';
import css from '../../GenuiBlock.module.css';

export const STEP_DURATION_MS = 2400;
type Position = { step: number; progress: number; playing: boolean };

/** A single clock drives the active nodes, path particles and narration. */
export function usePlayback(steps: DiagramPlaybackStep[] | undefined) {
  const [position, setPosition] = useState<Position>({ step: 0, progress: 0, playing: false });
  const [speed, setSpeed] = useState(1);
  const positionRef = useRef(position);
  positionRef.current = position;
  const root = useRef<HTMLElement>(null);
  const scope = JSON.stringify(steps);
  const count = steps?.length ?? 0;
  useEffect(() => {
    setPosition({ step: 0, progress: 0, playing: false });
  }, [scope]);
  useEffect(() => {
    if (!position.playing || !count) return;
    let request = 0;
    let previous = performance.now();
    const tick = (time: number) => {
      const elapsed = Math.max(0, time - previous);
      previous = time;
      const current = positionRef.current;
      if (!current.playing) return;
      let step = current.step;
      let progress = current.progress + (elapsed * speed) / STEP_DURATION_MS;
      while (progress >= 1 && step < count - 1) {
        progress -= 1;
        step += 1;
      }
      const ended = step === count - 1 && progress >= 1;
      const next = { step, progress: Math.min(1, progress), playing: !ended };
      positionRef.current = next;
      setPosition(next);
      if (!ended) request = requestAnimationFrame(tick);
    };
    request = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(request);
  }, [position.playing, speed, scope, count]);
  useEffect(() => {
    const pause = () => setPosition((current) => ({ ...current, playing: false }));
    const visibility = () => {
      if (document.hidden) pause();
    };
    document.addEventListener('visibilitychange', visibility);
    const observer =
      typeof IntersectionObserver === 'undefined'
        ? undefined
        : new IntersectionObserver((entries) => {
            if (entries.some((entry) => !entry.isIntersecting)) pause();
          });
    if (root.current) observer?.observe(root.current);
    return () => {
      document.removeEventListener('visibilitychange', visibility);
      observer?.disconnect();
    };
  }, []);
  const seek = (step: number) =>
    setPosition({ step: Math.max(0, Math.min(count - 1, step)), progress: 0, playing: false });
  const replay = () => setPosition({ step: 0, progress: 0, playing: true });
  const toggle = () =>
    setPosition((current) =>
      current.progress >= 1 && current.step === count - 1
        ? { step: 0, progress: 0, playing: true }
        : { ...current, playing: !current.playing }
    );
  return { ...position, count, speed, setSpeed, seek, replay, toggle, root };
}

export type PlaybackState = ReturnType<typeof usePlayback>;

/** Playback controls never use the model-action bridge. */
export function PlaybackControls({ player, steps }: { player: PlaybackState; steps: DiagramPlaybackStep[] }) {
  const step = steps[player.step] ?? steps[0];
  return (
    <section className={css.playback} data-testid='flow-player' data-step={player.step} data-playing={player.playing}>
      <div className={css.playbackControls}>
        <Button size='small' shape='round' type='primary' onClick={player.toggle}>
          {t(player.playing ? 'dgm.pause' : 'dgm.play')}
        </Button>
        <Button size='small' shape='round' disabled={player.step === 0} onClick={() => player.seek(player.step - 1)}>
          {t('dgm.previous')}
        </Button>
        <Button
          size='small'
          shape='round'
          disabled={player.step === player.count - 1}
          onClick={() => player.seek(player.step + 1)}
        >
          {t('dgm.next')}
        </Button>
        <Button size='small' shape='round' onClick={player.replay}>
          {t('dgm.replay')}
        </Button>
        <Select
          size='small'
          aria-label={t('dgm.speed')}
          style={{ width: 86 }}
          value={player.speed}
          onChange={player.setSpeed}
          options={[0.5, 1, 2].map((value) => ({ value, label: `${value}×` }))}
        />
        <span className={css.playbackCount}>
          {player.step + 1} / {player.count}
        </span>
      </div>
      <div
        className={css.playbackTrack}
        role='progressbar'
        aria-label={t('dgm.progress')}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(((player.step + player.progress) / player.count) * 100)}
      >
        <span style={{ width: `${((player.step + player.progress) / player.count) * 100}%` }} />
      </div>
      <div className={css.playbackNarration} aria-live='polite' aria-atomic='true'>
        <strong>{step.title}</strong>
        <p>{step.description}</p>
      </div>
    </section>
  );
}

/** Move a particle on the exact routed SVG edge, not a guessed straight line. */
export function FlowParticle({ path, progress, color }: { path: string; progress: number; color: string }) {
  const measure = useRef<SVGPathElement>(null);
  const particle = useRef<SVGCircleElement>(null);
  useLayoutEffect(() => {
    if (!measure.current?.getTotalLength || !particle.current) return;
    const point = measure.current.getPointAtLength(measure.current.getTotalLength() * progress);
    particle.current.setAttribute('cx', String(point.x));
    particle.current.setAttribute('cy', String(point.y));
  }, [path, progress]);
  return (
    <g aria-hidden='true'>
      <path ref={measure} d={path} fill='none' stroke='none' />
      <circle ref={particle} r='3.5' fill={color} className={css.flowParticle} data-flow-particle />
    </g>
  );
}
