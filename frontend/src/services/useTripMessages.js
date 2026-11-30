import { useEffect, useState, useSyncExternalStore } from 'react';
import { getChatHistory, getUnreadTripMessageCount, isIncomingTripMessage } from './tripComms';
import { playOfferAlertChime } from './sound';

function subscribe(onChange) {
  window.addEventListener('uber_chat_message', onChange);
  return () => window.removeEventListener('uber_chat_message', onChange);
}

export function useTripMessages(rideId) {
  return useSyncExternalStore(subscribe, () => getChatHistory(rideId));
}

export function useTripMessageNotification({ rideId, userId, peerId, role, chatOpen }) {
  const messages = useTripMessages(rideId);
  const readKey = rideId && userId ? `uber_trip_chat_read_${rideId}_${userId}` : null;
  const [cursor, setCursor] = useState(null);
  const [notice, setNotice] = useState(null);
  let lastRead = cursor?.key === readKey ? cursor.id : null;
  if (readKey && cursor?.key !== readKey) {
    try { lastRead = localStorage.getItem(readKey); } catch (_) {}
  }
  const lastMessageId = messages.at(-1)?.id;
  const context = { rideId, userId, peerId, role };
  const unread = chatOpen ? 0 : getUnreadTripMessageCount(messages, lastRead, context);

  useEffect(() => {
    if (!chatOpen || !readKey || !lastMessageId) return;
    setCursor({ key: readKey, id: lastMessageId });
    try { localStorage.setItem(readKey, lastMessageId); } catch (_) {}
  }, [chatOpen, readKey, lastMessageId]);

  useEffect(() => {
    if (chatOpen || !rideId) return;
    let timer;
    const onMessage = ({ detail }) => {
      if (!isIncomingTripMessage(detail, { rideId, userId, peerId, role })) return;
      clearTimeout(timer);
      setNotice(detail);
      playOfferAlertChime();
      timer = setTimeout(() => setNotice(null), 5000);
    };
    window.addEventListener('uber_chat_message', onMessage);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('uber_chat_message', onMessage);
      setNotice(null);
    };
  }, [chatOpen, rideId, userId, peerId, role]);

  return { unread, notice: !chatOpen && isIncomingTripMessage(notice, context) ? notice : null };
}
