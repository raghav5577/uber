import React from 'react';
import { createPortal } from 'react-dom';
import { MessageSquare } from 'lucide-react';

export function UnreadMessageBadge({ count }) {
  if (!count) return null;
  return (
    <span className="min-w-4 h-4 px-1 inline-flex items-center justify-center rounded-full bg-emerald-500 text-black text-[9px] font-extrabold">
      {count > 9 ? '9+' : count}
    </span>
  );
}

export function TripMessageNotification({ message, senderName, onOpen }) {
  if (!message) return null;
  return createPortal(
    <div className="fixed top-16 left-3 right-3 sm:left-auto sm:right-6 sm:w-80 z-[100]">
      <button
        type="button"
        onClick={onOpen}
        className="w-full flex items-center gap-3 rounded-2xl border border-neutral-800 bg-neutral-900 px-4 py-3 text-left text-white shadow-2xl"
      >
        <MessageSquare className="w-5 h-5 shrink-0 text-emerald-400" aria-hidden="true" />
        <span role="status" className="min-w-0">
          <span className="block truncate text-xs font-bold">New message from {senderName}</span>
          <span className="block truncate text-xs text-neutral-400">{message.text}</span>
        </span>
      </button>
    </div>,
    document.body
  );
}
