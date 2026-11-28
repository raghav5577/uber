import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { X, Send, User, Shield, MessageSquare, CheckCheck } from 'lucide-react';
import { getChatHistory, sendChatMessage } from '../services/tripComms';

export default function ActiveChatModal({
  rideId,
  currentRole = 'rider',
  currentUserId,
  currentUserName,
  targetId,
  targetName,
  onClose
}) {
  const [messages, setMessages] = useState(() => getChatHistory(rideId));
  const [inputText, setInputText] = useState('');
  const messagesEndRef = useRef(null);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages]);

  // Listen for real-time messages (via WebSocket or cross-tab broadcast)
  useEffect(() => {
    const handleMessage = (e) => {
      const msg = e.detail;
      if (msg && msg.rideId === rideId) {
        setMessages((prev) => {
          if (prev.some((m) => m.id === msg.id)) return prev;
          return [...prev, msg];
        });
      }
    };

    window.addEventListener('uber_chat_message', handleMessage);
    return () => window.removeEventListener('uber_chat_message', handleMessage);
  }, [rideId]);

  const handleSend = (e) => {
    e.preventDefault();
    if (!inputText.trim()) return;

    const newMsg = sendChatMessage({
      rideId,
      fromRole: currentRole,
      senderId: currentUserId,
      senderName: currentUserName,
      targetId,
      text: inputText.trim()
    });

    if (newMsg) {
      setMessages((prev) => {
        if (prev.some((m) => m.id === newMsg.id)) return prev;
        return [...prev, newMsg];
      });
      setInputText('');
    }
  };

  return createPortal(
    <div className="fixed inset-0 z-[99999] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4 select-none">
      <div className="bg-neutral-950 border border-neutral-800 rounded-3xl max-w-md w-full h-[580px] shadow-2xl flex flex-col overflow-hidden animate-in fade-in zoom-in-95 duration-200">
        {/* Header */}
        <div className="bg-black px-6 py-4 border-b border-neutral-800 flex items-center justify-between shrink-0">
          <div className="flex items-center space-x-3">
            <div className="relative">
              <div className="w-10 h-10 rounded-full bg-neutral-800 border border-neutral-700 flex items-center justify-center text-sm font-black text-white">
                {targetName?.charAt(0).toUpperCase() || 'U'}
              </div>
              <div className="w-3 h-3 rounded-full bg-emerald-500 border-2 border-black absolute -bottom-0.5 -right-0.5" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-white">{targetName || 'Driver Partner'}</h3>
              <div className="text-[10px] text-emerald-400 font-semibold flex items-center space-x-1">
                <span>Active Trip Chat</span>
                <span>•</span>
                <span className="text-neutral-400">WebSocket Connected</span>
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-full text-neutral-400 hover:text-white hover:bg-neutral-900 transition cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Messages Body */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-neutral-900/60">
          {messages.length === 0 ? (
            <div className="text-center py-16 text-neutral-500 text-xs space-y-2">
              <MessageSquare className="w-8 h-8 mx-auto text-neutral-600" />
              <p>No messages yet. Send a message to coordinate pickup spot or timing.</p>
            </div>
          ) : (
            messages.map((m) => {
              const isMe = m.fromRole === currentRole;
              return (
                <div
                  key={m.id}
                  className={`flex flex-col ${isMe ? 'items-end' : 'items-start'}`}
                >
                  <div
                    className={`max-w-[78%] px-4 py-2.5 rounded-2xl text-xs leading-relaxed shadow-sm ${
                      isMe
                        ? 'bg-emerald-500 text-black font-medium rounded-br-none'
                        : 'bg-neutral-800 text-white rounded-bl-none border border-neutral-700'
                    }`}
                  >
                    <div>{m.text}</div>
                    <div
                      className={`text-[9px] mt-1 flex items-center justify-end space-x-1 ${
                        isMe ? 'text-black/70' : 'text-neutral-400'
                      }`}
                    >
                      <span>{m.timestamp}</span>
                      {isMe && <CheckCheck className="w-3 h-3 inline text-black/80" />}
                    </div>
                  </div>
                </div>
              );
            })
          )}
          <div ref={messagesEndRef} />
        </div>

        {/* Input Footer */}
        <form onSubmit={handleSend} className="p-3 bg-black border-t border-neutral-800 flex items-center space-x-2">
          <input
            type="text"
            value={inputText}
            onChange={(e) => setInputText(e.target.value)}
            placeholder={`Message ${targetName || (currentRole === 'rider' ? 'driver' : 'rider')}...`}
            className="flex-1 h-11 px-4 rounded-xl bg-neutral-900 border border-neutral-700 text-xs text-white placeholder-neutral-500 focus:outline-none focus:border-emerald-500 transition"
            autoFocus
          />
          <button
            type="submit"
            disabled={!inputText.trim()}
            className="h-11 px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-black font-bold text-xs transition flex items-center justify-center disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer shadow"
          >
            <Send className="w-4 h-4" />
          </button>
        </form>
      </div>
    </div>,
    document.body
  );
}
