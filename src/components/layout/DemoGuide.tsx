import { useNavigate } from 'react-router-dom';
import { Boxes, Gauge, History, ListFilter, Play, Siren } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { Modal } from '../ui/Overlays';
import { Button } from '../ui/Primitives';
import { usePreferences } from '../../stores/PreferencesContext';
import { useStreamService } from '../../stores/StreamProvider';
import { useUI } from '../../stores/UIContext';
import { useToast } from '../../stores/ToastContext';

interface GuideStep {
  number: string;
  title: string;
  description: string;
  cta: string;
  icon: LucideIcon;
  action: () => void;
}

export function DemoGuide() {
  const navigate = useNavigate();
  const { guideOpen, closeGuide } = useUI();
  const { preferences, updatePreferences } = usePreferences();
  const streamService = useStreamService();
  const { pushToast } = useToast();

  const go = (to: string) => {
    navigate(to);
    closeGuide();
  };

  const startTrafficSpike = () => {
    updatePreferences({ streamScenario: 'traffic-spike', guideDismissed: true });
    streamService.resume();
    pushToast({
      title: 'Scenario armed · Traffic Spike',
      message: 'The synthetic mesh ramps to roughly 3× traffic, pushing CPU, latency and queues together.',
      tone: 'info',
    });
    go('/command-center');
  };

  const steps: GuideStep[] = [
    {
      number: '01',
      title: 'Arm a traffic spike',
      description: 'Switch the synthetic mesh into a 3× surge and watch CPU, latency, queues and alerts move together.',
      cta: 'Start spike',
      icon: Play,
      action: startTrafficSpike,
    },
    {
      number: '02',
      title: 'Read the Infrastructure Observatory',
      description: 'Open service telemetry. Select payments-api or db-gateway to inspect P50/P95/P99 history and linked incidents.',
      cta: 'Open infrastructure',
      icon: Boxes,
      action: () => go('/infrastructure'),
    },
    {
      number: '03',
      title: 'Inspect the live event pipeline',
      description: 'Search, filter and virtualise the retained event sample. Open a row to inspect its structured payload and raw JSON.',
      cta: 'Open stream explorer',
      icon: ListFilter,
      action: () => go('/stream'),
    },
    {
      number: '04',
      title: 'Work an alert and incident',
      description: 'Alert rules evaluate every snapshot. Acknowledge alerts, open the auto-created incident, assign an owner and resolve it.',
      cta: 'Open incidents',
      icon: Siren,
      action: () => go('/incidents'),
    },
    {
      number: '05',
      title: 'Replay the recorded incident',
      description: 'Eight deterministic sessions are recorded locally. Scrub, change speed and watch the same event sequence without new generation.',
      cta: 'Open replay',
      icon: History,
      action: () => go('/replay'),
    },
    {
      number: '06',
      title: 'Benchmark the processing pipeline',
      description: 'Compare naive main-thread updates with the optimised worker pipeline. Every number is measured in this browser.',
      cta: 'Open performance lab',
      icon: Gauge,
      action: () => go('/performance'),
    },
  ];

  const dismissForever = () => {
    updatePreferences({ guideDismissed: true });
    closeGuide();
  };

  return (
    <Modal
      open={guideOpen}
      onClose={closeGuide}
      title="Four minutes through PulseGrid"
      description="A guided path through the product and the engineering underneath it."
      size="lg"
      className="guide-dialog"
      footer={
        <>
          <Button variant="ghost" onClick={dismissForever}>
            Don’t show this again
          </Button>
          <Button variant="ghost" onClick={closeGuide}>
            Close
          </Button>
          <Button variant="primary" icon={Play} onClick={startTrafficSpike}>
            Arm traffic spike
          </Button>
        </>
      }
    >
      <div className="guide-surface" style={{ background: 'transparent' }}>
        <p className="guide-intro">
          PulseGrid is a local-first monitoring workspace: synthetic market and infrastructure streams are generated in a Web
          Worker, aggregated into compact snapshots, evaluated by an alert engine and rendered through Canvas charts and a
          virtualised table. Nothing here is a live exchange or real telemetry feed.
        </p>
        <div className="guide-steps">
          {steps.map((step) => {
            const Icon = step.icon;
            return (
              <article className="guide-step" key={step.number}>
                <div className="guide-step-head">
                  <span className="guide-num">{step.number}</span>
                  <Icon size={14} aria-hidden="true" style={{ color: 'var(--text-muted)' }} />
                  <h3>{step.title}</h3>
                </div>
                <p>{step.description}</p>
                <Button size="sm" onClick={step.action}>
                  {step.cta}
                </Button>
              </article>
            );
          })}
        </div>
        <p className="guide-limit">
          {preferences.watchlist.length} instruments are on your watchlist. Preferences, alerts, incidents, benchmark runs and
          imported replays stay in this browser; no account or network connection is required.
        </p>
      </div>
    </Modal>
  );
}
