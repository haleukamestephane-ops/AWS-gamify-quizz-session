import React, { useEffect, useRef, useState } from 'react';
import { useLanguage } from '../lib/i18n.jsx';
import { stageSound } from '../lib/stageSound.js';

const SHELL_COLORS = ['#FF9900', '#E11D48', '#2563EB', '#059669', '#FFB84D', '#FFFFFF'];
const CONFETTI_COLORS = ['#FF9900', '#E11D48', '#2563EB', '#059669', '#FFB84D', '#FFFFFF'];

function CrownSvg() {
  return (
    <svg width="44" height="44" viewBox="0 0 48 48" aria-hidden="true">
      <path
        d="M6 36L10 14L19 24L24 10L29 24L38 14L42 36H6Z"
        fill="#FF9900"
        stroke="#CC7A00"
        strokeWidth="2.5"
        strokeLinejoin="round"
      />
      <rect x="6" y="38" width="36" height="4" rx="2" fill="#FF9900" />
    </svg>
  );
}

function getGradeLabel(correctCount, totalQuestions, t) {
  const pct = totalQuestions > 0 ? Math.round((correctCount / totalQuestions) * 100) : 0;
  let label = t('gradeChallenger');
  if (pct >= 90) label = t('gradeMaster');
  else if (pct >= 75) label = t('gradeExpert');
  else if (pct >= 60) label = t('gradeSolid');
  return { pct, label };
}

function AnimatedScore({ target, active }) {
  const [value, setValue] = useState(0);

  useEffect(() => {
    if (!active) {
      setValue(0);
      return undefined;
    }
    const start = performance.now();
    const duration = 850;
    let raf = 0;

    const tick = (now) => {
      const progress = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      setValue(Math.round(target * eased));
      if (progress < 1) {
        raf = requestAnimationFrame(tick);
      }
    };

    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, active]);

  return <>{value.toLocaleString()} pts</>;
}

function FireworksCanvas({ active, championActive, burstNonce }) {
  const canvasRef = useRef(null);
  const championActiveRef = useRef(championActive);
  championActiveRef.current = championActive;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !active) return undefined;
    const ctx = canvas.getContext('2d');
    if (!ctx) return undefined;

    let width = window.innerWidth;
    let height = window.innerHeight;
    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = width * dpr;
      canvas.height = height * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener('resize', resize);

    const rockets = [];
    const sparks = [];

    const spawnBurst = (cx, cy, count = 48, power = 5.4, palette = SHELL_COLORS) => {
      const colorA = palette[Math.floor(Math.random() * palette.length)];
      const colorB = palette[Math.floor(Math.random() * palette.length)];
      for (let i = 0; i < count; i += 1) {
        const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.25;
        const speed = (0.35 + Math.random() * 0.85) * power;
        sparks.push({
          x: cx,
          y: cy,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          alpha: 1,
          decay: 0.012 + Math.random() * 0.014,
          size: 2 + Math.random() * 2.4,
          color: i % 2 === 0 ? colorA : colorB,
          crackle: Math.random() < 0.35,
        });
      }
    };

    const launchRocket = (targetX, targetY) => {
      rockets.push({
        x: targetX + (Math.random() - 0.5) * 60,
        y: height + 10,
        vx: (Math.random() - 0.5) * 1.6,
        vy: -(8.5 + Math.random() * 3.5),
        targetY,
        color: SHELL_COLORS[Math.floor(Math.random() * SHELL_COLORS.length)],
      });
    };

    spawnBurst(width * 0.25, height * 0.28, 36, 4.4);
    spawnBurst(width * 0.75, height * 0.28, 36, 4.4);

    let frame = 0;
    let raf = 0;
    const loop = () => {
      frame += 1;
      ctx.globalCompositeOperation = 'destination-out';
      ctx.fillStyle = 'rgba(0, 0, 0, 0.18)';
      ctx.fillRect(0, 0, width, height);
      ctx.globalCompositeOperation = 'lighter';

      if (frame % 40 === 0) {
        launchRocket(width * (0.15 + Math.random() * 0.7), height * (0.14 + Math.random() * 0.28));
      }

      if (championActiveRef.current && frame % 26 === 0) {
        const angle = Math.random() * Math.PI * 2;
        const rx = width * 0.5 + Math.cos(angle) * (95 + Math.random() * 90);
        const ry = height * 0.32 + Math.sin(angle) * (40 + Math.random() * 48);
        spawnBurst(rx, ry, 24, 3.6, ['#FBBF24', '#E21B3C', '#FFFFFF', '#1368CE']);
      }

      for (let i = rockets.length - 1; i >= 0; i -= 1) {
        const r = rockets[i];
        r.x += r.vx;
        r.y += r.vy;
        r.vy += 0.11;

        ctx.fillStyle = r.color;
        ctx.beginPath();
        ctx.arc(r.x, r.y, 2.8, 0, Math.PI * 2);
        ctx.fill();

        if (r.y <= r.targetY || r.vy >= -1.2) {
          spawnBurst(r.x, r.y, 52, 5.5);
          rockets.splice(i, 1);
        }
      }

      for (let i = sparks.length - 1; i >= 0; i -= 1) {
        const s = sparks[i];
        s.x += s.vx;
        s.y += s.vy;
        s.vx *= 0.985;
        s.vy = s.vy * 0.985 + 0.065;
        s.alpha -= s.decay;

        if (s.alpha <= 0) {
          sparks.splice(i, 1);
          continue;
        }

        const flicker = s.crackle && Math.random() < 0.3 ? 0.35 : 1;
        ctx.globalAlpha = Math.max(0, s.alpha * flicker);
        ctx.fillStyle = s.color;
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.size, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.globalAlpha = 1;
      raf = requestAnimationFrame(loop);
    };

    raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize);
    };
  }, [active, burstNonce]);

  return <canvas ref={canvasRef} className="fireworks-canvas" aria-hidden="true" />;
}

export function PodiumCeremony({ podiumTop3 = [], restTop5 = [], totalQuestions = 0, replayKey = 0 }) {
  const { t } = useLanguage();
  const [stageStep, setStageStep] = useState(0);

  const first = podiumTop3[0] || null;
  const second = podiumTop3[1] || null;
  const third = podiumTop3[2] || null;

  useEffect(() => {
    setStageStep(0);
    const timers = [];

    if (third) {
      timers.push(
        setTimeout(() => {
          setStageStep(1);
          stageSound.playStageReveal(3);
        }, 450),
      );
    }
    if (second) {
      timers.push(
        setTimeout(() => {
          setStageStep(2);
          stageSound.playStageReveal(2);
        }, third ? 1700 : 500),
      );
    }
    if (first) {
      timers.push(
        setTimeout(() => {
          setStageStep(3);
          stageSound.playStageReveal(1);
        }, third ? 3100 : second ? 1800 : 500),
      );
    }

    return () => timers.forEach(clearTimeout);
  }, [replayKey, Boolean(first), Boolean(second), Boolean(third)]);

  const showThird = Boolean(third) && stageStep >= 1;
  const showSecond = Boolean(second) && stageStep >= 2;
  const showFirst = Boolean(first) && stageStep >= 3;

  const renderWinnerCard = (player, rank, visible, rankTitle) => {
    if (!player) return null;
    const { pct, label } = getGradeLabel(player.correctCount || 0, totalQuestions, t);

    return (
      <div className={`ceremony-slot ceremony-rank-${rank} ${visible ? 'entered' : 'waiting'}`}>
        <div className={`winner-card-above ${rank === 1 ? 'champion-card' : ''}`}>
          {rank === 1 && (
            <>
              <div className="champion-rays" aria-hidden="true" />
              <div className="petard-ring" aria-hidden="true">
                {Array.from({ length: 12 }).map((_, idx) => (
                  <span
                    key={idx}
                    className="petard-spark"
                    style={{ '--spark-angle': `${idx * 30}deg` }}
                  />
                ))}
              </div>
              <div className="champion-crown-wrap">
                <CrownSvg />
              </div>
            </>
          )}
          <div className="winner-rank-tag">{rankTitle}</div>
          <div className={`winner-pseudo ${rank === 1 ? 'champion-pseudo' : ''}`}>
            {player.nickname}
          </div>
          <div className="winner-score-readout">
            <AnimatedScore target={player.score || 0} active={visible} />
          </div>
          <div className="winner-grade-row">
            <span className="winner-grade-pill">{label}</span>
            <span className="winner-meta-pill">
              {player.correctCount || 0}/{totalQuestions} ({pct}%)
            </span>
            {player.bestStreak > 1 && (
              <span className="winner-meta-pill">x{player.bestStreak}</span>
            )}
          </div>
        </div>

        <div className={`pedestal-block pedestal-${rank}`}>#{rank}</div>
      </div>
    );
  };

  return (
    <div className="ceremony-wrapper">
      <FireworksCanvas active={true} championActive={showFirst} burstNonce={replayKey} />

      <div className="confetti-layer" aria-hidden="true">
        {Array.from({ length: 30 }).map((_, i) => (
          <span
            key={i}
            className="confetti-piece"
            style={{
              left: `${(i * 3.3) % 100}%`,
              backgroundColor: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
              animationDelay: `${(i % 7) * 0.42}s`,
              animationDuration: `${3.3 + (i % 4) * 0.5}s`,
            }}
          />
        ))}
      </div>

      {showFirst && <div className="champion-spotlight" aria-hidden="true" />}

      <div className="ceremony-podium-grid">
        {renderWinnerCard(second, 2, showSecond, t('runnerUpLabel'))}
        {renderWinnerCard(first, 1, showFirst, t('championLabel'))}
        {renderWinnerCard(third, 3, showThird, t('thirdPlaceLabel'))}
      </div>

      {showFirst && restTop5.length > 0 && (
        <div className="ceremony-runners">
          <div className="ceremony-runners-title">{t('honorableMentions')}</div>
          <div className="leaderboard-list">
            {restTop5.map((entry) => {
              const { pct } = getGradeLabel(entry.correctCount || 0, totalQuestions, t);
              return (
                <div key={entry.playerId} className="leaderboard-row">
                  <span>#{entry.rank}</span>
                  <span>{entry.nickname}</span>
                  <span style={{ color: 'var(--text-muted)', fontSize: '1.05rem' }}>
                    {entry.correctCount}/{totalQuestions} ({pct}%)
                  </span>
                  <span style={{ textAlign: 'right' }}>{entry.score.toLocaleString()} pts</span>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
