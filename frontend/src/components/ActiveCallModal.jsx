import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { Phone, PhoneOff, Mic, MicOff, Volume2, VolumeX, Shield, Radio } from 'lucide-react';
import { acceptVoiceCall, endVoiceCall } from '../services/tripComms';

export default function ActiveCallModal({ callState, currentRole = 'rider', onClose }) {
  const [isMuted, setIsMuted] = useState(false);
  const [isSpeaker, setIsSpeaker] = useState(true);
  const [seconds, setSeconds] = useState(0);
  const audioContextRef = useRef(null);
  const ringOscillatorRef = useRef(null);

  const isIncoming = callState && callState.callerRole !== currentRole;
  const isConnected = callState && callState.status === 'connected';

  // Call duration counter
  useEffect(() => {
    let interval = null;
    if (isConnected) {
      interval = setInterval(() => {
        setSeconds((s) => s + 1);
      }, 1000);
    } else {
      setSeconds(0);
    }
    return () => {
      if (interval) clearInterval(interval);
    };
  }, [isConnected]);

  // Web Audio Ringing Tone Synthesizer
  useEffect(() => {
    let ringInterval = null;
    if (callState && callState.status === 'ringing') {
      try {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (AudioCtx) {
          const ctx = new AudioCtx();
          audioContextRef.current = ctx;

          const playRingTone = () => {
            if (ctx.state === 'suspended') {
              ctx.resume().catch(() => {});
            }
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.type = 'sine';
            osc.frequency.setValueAtTime(440, ctx.currentTime);
            gain.gain.setValueAtTime(0.08, ctx.currentTime);
            gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 1.2);
            osc.connect(gain);
            gain.connect(ctx.destination);
            osc.start();
            osc.stop(ctx.currentTime + 1.2);
          };

          playRingTone();
          ringInterval = setInterval(playRingTone, 2500);
        }
      } catch (_) {}
    }

    return () => {
      if (ringInterval) clearInterval(ringInterval);
      if (audioContextRef.current) {
        try {
          audioContextRef.current.close().catch(() => {});
        } catch (_) {}
      }
    };
  }, [callState?.status]);

  if (!callState || callState.status === 'ended') {
    return null;
  }

  const formatTime = (totalSeconds) => {
    const mins = Math.floor(totalSeconds / 60);
    const secs = totalSeconds % 60;
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  };

  const handleAccept = () => {
    acceptVoiceCall({
      rideId: callState.rideId,
      targetId: callState.callerId
    });
  };

  const handleEnd = () => {
    endVoiceCall({
      rideId: callState.rideId,
      targetId: callState.callerRole === currentRole ? callState.targetId : callState.callerId
    });
    onClose?.();
  };

  const displayName = isIncoming
    ? callState.callerName || (currentRole === 'rider' ? 'Driver Partner' : 'Rider Passenger')
    : currentRole === 'rider'
    ? callState.targetName || 'Driver Partner'
    : callState.targetName || 'Rider Passenger';

  return createPortal(
    <div className="fixed inset-0 z-[99999] bg-black/80 backdrop-blur-md flex items-center justify-center p-4 select-none">
      <div className="bg-neutral-900 border border-neutral-800 rounded-3xl max-w-sm w-full p-8 shadow-2xl text-center space-y-6 animate-in fade-in zoom-in-95 duration-200">
        {/* Security badge */}
        <div className="inline-flex items-center space-x-1.5 px-3 py-1 rounded-full bg-neutral-800 border border-neutral-700 text-[11px] font-semibold text-neutral-300">
          <Shield className="w-3.5 h-3.5 text-emerald-400" />
          <span>Uber VoIP Protected Handshake</span>
        </div>

        {/* Avatar with pulsing rings */}
        <div className="relative w-28 h-28 mx-auto flex items-center justify-center">
          {callState.status === 'ringing' && (
            <div className="absolute inset-0 rounded-full border-2 border-emerald-500 animate-ping opacity-75" />
          )}
          {isConnected && (
            <div className="absolute inset-0 rounded-full border-2 border-emerald-400 animate-pulse" />
          )}
          <div className="w-24 h-24 rounded-full bg-neutral-800 border-2 border-neutral-700 flex items-center justify-center text-3xl font-black text-white shadow-xl">
            {displayName.charAt(0).toUpperCase()}
          </div>
        </div>

        {/* Caller Info */}
        <div>
          <h3 className="text-xl font-bold text-white tracking-tight">{displayName}</h3>
          <p className="text-xs text-neutral-400 mt-1">
            {isConnected ? (
              <span className="text-emerald-400 font-mono font-bold tracking-wider">
                Connected • {formatTime(seconds)}
              </span>
            ) : isIncoming ? (
              <span className="text-amber-400 font-medium animate-pulse">Incoming Audio Call...</span>
            ) : (
              <span className="text-neutral-400 font-medium">Ringing driver...</span>
            )}
          </p>
          {callState.callerVehicle && (
            <div className="text-[11px] text-neutral-500 mt-0.5 font-medium">
              {callState.callerVehicle}
            </div>
          )}
        </div>

        {/* Audio Controls (when connected) */}
        {isConnected && (
          <div className="flex items-center justify-center space-x-6 py-2">
            <button
              type="button"
              onClick={() => setIsMuted(!isMuted)}
              className={`p-3.5 rounded-full border transition cursor-pointer ${
                isMuted
                  ? 'bg-rose-950/80 border-rose-500 text-rose-400'
                  : 'bg-neutral-800 border-neutral-700 text-neutral-200 hover:text-white'
              }`}
            >
              {isMuted ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
            </button>
            <button
              type="button"
              onClick={() => setIsSpeaker(!isSpeaker)}
              className={`p-3.5 rounded-full border transition cursor-pointer ${
                isSpeaker
                  ? 'bg-neutral-800 border-neutral-700 text-emerald-400'
                  : 'bg-neutral-800 border-neutral-700 text-neutral-400'
              }`}
            >
              {isSpeaker ? <Volume2 className="w-5 h-5" /> : <VolumeX className="w-5 h-5" />}
            </button>
          </div>
        )}

        {/* Action Buttons */}
        <div className="pt-2">
          {isIncoming && !isConnected ? (
            <div className="grid grid-cols-2 gap-4">
              <button
                type="button"
                onClick={handleEnd}
                className="h-13 rounded-2xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-sm transition flex items-center justify-center space-x-2 shadow-lg cursor-pointer"
              >
                <PhoneOff className="w-5 h-5" />
                <span>Decline</span>
              </button>
              <button
                type="button"
                onClick={handleAccept}
                className="h-13 rounded-2xl bg-emerald-500 hover:bg-emerald-400 text-black font-extrabold text-sm transition flex items-center justify-center space-x-2 shadow-lg cursor-pointer animate-bounce"
              >
                <Phone className="w-5 h-5" />
                <span>Answer</span>
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={handleEnd}
              className="w-full h-13 rounded-2xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-sm transition flex items-center justify-center space-x-2 shadow-lg cursor-pointer"
            >
              <PhoneOff className="w-5 h-5" />
              <span>End Call</span>
            </button>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}
