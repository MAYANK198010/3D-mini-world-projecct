/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { X, CheckCircle2, Accessibility, ShieldCheck, HeartHandshake, Eye } from 'lucide-react';

interface AccessibilityGuideModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const AccessibilityGuideModal: React.FC<AccessibilityGuideModalProps> = ({
  isOpen,
  onClose
}) => {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70">
      <div className="bg-slate-900 border border-slate-700 rounded-2xl shadow-2xl max-w-2xl w-full max-h-[85vh] overflow-y-auto text-slate-100 p-6">
        <div className="flex items-center justify-between border-b border-slate-800 pb-3 mb-4">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-emerald-500/20 text-emerald-400">
              <Accessibility className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-100">
                Universal Accessibility &amp; Inclusive Living Architecture
              </h2>
              <p className="text-xs text-slate-400">
                Built for seamless independence and mobility for all users
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
            aria-label="Close modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="space-y-4 text-xs">
          {/* Universal Design Pillars */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="bg-slate-800/80 border border-slate-700/60 p-3.5 rounded-xl">
              <div className="flex items-center gap-2 text-emerald-400 font-semibold mb-1.5">
                <ShieldCheck className="w-4 h-4" />
                <span>Zero-Barrier ADA Architecture</span>
              </div>
              <ul className="space-y-1.5 text-slate-300">
                <li className="flex items-start gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 mt-0.5 shrink-0" />
                  <span><strong>1:12 Ramp:</strong> 4.8m gentle slope run with continuous dual-height handrails (36&quot; and 28&quot;).</span>
                </li>
                <li className="flex items-start gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 mt-0.5 shrink-0" />
                  <span><strong>Tactile Warning Paving:</strong> High-contrast yellow blister pavers at all thresholds.</span>
                </li>
                <li className="flex items-start gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 mt-0.5 shrink-0" />
                  <span><strong>Zero-Step Transitions:</strong> Perfectly flush level interior thresholds between all rooms.</span>
                </li>
              </ul>
            </div>

            <div className="bg-slate-800/80 border border-slate-700/60 p-3.5 rounded-xl">
              <div className="flex items-center gap-2 text-blue-400 font-semibold mb-1.5">
                <HeartHandshake className="w-4 h-4" />
                <span>Interior Clearance &amp; Ergonomics</span>
              </div>
              <ul className="space-y-1.5 text-slate-300">
                <li className="flex items-start gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 text-blue-400 mt-0.5 shrink-0" />
                  <span><strong>60&quot; Turnaround Radii:</strong> Unobstructed 1500mm wheelchair turnaround zones in every living space.</span>
                </li>
                <li className="flex items-start gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 text-blue-400 mt-0.5 shrink-0" />
                  <span><strong>Roll-Under Counters:</strong> 27&quot; open knee clearance under kitchen sink and cooktop.</span>
                </li>
                <li className="flex items-start gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 text-blue-400 mt-0.5 shrink-0" />
                  <span><strong>Motorized Lift Table:</strong> Central table height smoothly adjusts from 65cm to 86cm.</span>
                </li>
              </ul>
            </div>
          </div>

          {/* Roll-In Bathroom & Inclusive Park */}
          <div className="bg-slate-800/80 border border-slate-700/60 p-3.5 rounded-xl">
            <h3 className="font-semibold text-slate-200 mb-2">Bathroom &amp; Inclusive Sensory Park Specifications</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-slate-300">
              <div>
                <strong className="text-slate-100 block mb-1">Universal Roll-In Bath:</strong>
                <p>Curbless shower with fold-down teak bench, non-slip textured stone flooring, stainless steel L-shaped grab bars, 18-inch raised toilet with drop-down safety arms, and tilted roll-under mirror.</p>
              </div>
              <div>
                <strong className="text-slate-100 block mb-1">Inclusive Sensory Park:</strong>
                <p>2-meter wide continuous smooth loop pathway, raised 75cm botanical planter beds with aromatic herbs, wheelchair glider platform with ramp lock, and companion seating pavilions.</p>
              </div>
            </div>
          </div>

          {/* Digital Accessibility in the App */}
          <div className="bg-emerald-950/40 border border-emerald-800/60 p-3.5 rounded-xl text-emerald-200">
            <div className="flex items-center gap-2 font-semibold mb-1">
              <Eye className="w-4 h-4 text-emerald-400" />
              <span>Built-in Digital Accessibility Features</span>
            </div>
            <p className="text-[11px] leading-relaxed text-emerald-300/90">
              This application includes native Text-to-Speech (TTS) narration of all geographic and architectural features, high-contrast visualizer overlays, Web Audio feedback synthesizer with complete mute control, and single-click camera teleportation for effortless navigation.
            </p>
          </div>
        </div>

        <div className="mt-5 pt-3 border-t border-slate-800 flex justify-end">
          <button
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-medium text-xs transition-colors shadow-md"
          >
            Close &amp; Return to 3D Realm
          </button>
        </div>
      </div>
    </div>
  );
};
