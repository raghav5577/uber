import React, { useState, useEffect, useRef } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import {
  Car,
  Navigation,
  Clock,
  ChevronDown,
  Globe,
  HelpCircle,
  MapPin,
  Calendar,
  Package,
  Layers,
  ArrowRight,
  ShieldCheck,
  Plane,
  Bike as BikeIcon,
  X,
  Loader2
} from 'lucide-react';
import { getCurrentRider } from '../services/auth';
import { searchLocations, searchLocalLocations, reverseGeocode } from '../services/geocoding';

// Popular destinations for instant suggestions on focus
const POPULAR_PICKUP = [
  { id: 'pop_p1', name: 'Bennett University', address: 'Plot No 8-11, TechZone 2, Greater Noida', category: 'Campus' },
  { id: 'pop_p2', name: 'Pari Chowk Metro Station', address: 'Aqua Line, Knowledge Park I, Greater Noida', category: 'Metro' },
  { id: 'pop_p3', name: 'Alpha 1 Commercial Belt', address: 'Sector Alpha 1, Greater Noida', category: 'Commercial' },
  { id: 'pop_p4', name: 'Botanical Garden Metro Station', address: 'Lieutenant Vijyant Thapar Marg, Noida', category: 'Metro' }
];

const POPULAR_DROPOFF = [
  { id: 'pop_d1', name: 'Alpha 2 Main Market', address: 'Block F, Sector Alpha II, Greater Noida', category: 'Market' },
  { id: 'pop_d2', name: 'The Grand Venice Mall', address: 'Near Pari Chowk, Greater Noida', category: 'Mall' },
  { id: 'pop_d3', name: 'Gaur City Mall', address: 'Greater Noida West, Sector 4', category: 'Mall' },
  { id: 'pop_d4', name: 'Connaught Place', address: 'Inner Circle, Central Delhi', category: 'Landmark' },
  { id: 'pop_d5', name: 'Indira Gandhi International Airport', address: 'Terminal 3, New Delhi', category: 'Airport' }
];

export default function LandingPage() {
  const navigate = useNavigate();
  const [currentRider, setCurrentRider] = useState(getCurrentRider());

  useEffect(() => {
    const handleAuth = () => setCurrentRider(getCurrentRider());
    window.addEventListener('uber_auth_changed', handleAuth);
    return () => window.removeEventListener('uber_auth_changed', handleAuth);
  }, []);

  // Starting point is automatically picked from the current location
  const [pickupText, setPickupText] = useState(() => {
    return localStorage.getItem('uber_current_pickup') || 'Bennett University';
  });
  const [dropoffText, setDropoffText] = useState('');
  const [activeInput, setActiveInput] = useState(null); // 'pickup' | 'dropoff' | null
  const [pickupSuggestions, setPickupSuggestions] = useState([]);
  const [dropoffSuggestions, setDropoffSuggestions] = useState([]);
  const [isSearchingPickup, setIsSearchingPickup] = useState(false);
  const [isSearchingDropoff, setIsSearchingDropoff] = useState(false);

  const pickupTimeoutRef = useRef(null);
  const dropoffTimeoutRef = useRef(null);
  const abortControllerRef = useRef(null);
  const containerRef = useRef(null);

  // Auto-detect and reverse-geocode current geolocation on landing
  useEffect(() => {
    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        async (pos) => {
          try {
            const loc = await reverseGeocode(pos.coords.latitude, pos.coords.longitude);
            if (loc && loc.name) {
              setPickupText(loc.name);
              localStorage.setItem('uber_current_pickup', loc.name);
            }
          } catch (err) {
            console.warn('[Geolocation reverseGeocode error]:', err);
          }
        },
        () => {
          // If permission is denied or pending, Bennett University remains the default starting point
        },
        { timeout: 6000, maximumAge: 300000 }
      );
    }
  }, []);

  const handleUseCurrentLocation = () => {
    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        async (pos) => {
          try {
            const loc = await reverseGeocode(pos.coords.latitude, pos.coords.longitude);
            if (loc && loc.name) {
              setPickupText(loc.name);
              localStorage.setItem('uber_current_pickup', loc.name);
            }
          } catch (_) {
            setPickupText('Bennett University');
          }
        },
        () => {
          setPickupText('Bennett University');
        },
        { enableHighAccuracy: true, timeout: 6000 }
      );
    } else {
      setPickupText('Bennett University');
    }
    setPickupSuggestions([]);
    setActiveInput(null);
  };

  // Close suggestions on outside click
  useEffect(() => {
    const handleClickOutside = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setActiveInput(null);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const [activeMenu, setActiveMenu] = useState(false);
  const [showPickupTimeMenu, setShowPickupTimeMenu] = useState(false);
  const [pickupTimeOption, setPickupTimeOption] = useState('Pickup now');
  const [showCityModal, setShowCityModal] = useState(false);
  const [selectedCity, setSelectedCity] = useState('Delhi NCR, IN');

  const CITIES = [
    'Delhi NCR, IN',
    'Greater Noida, IN',
    'Noida, IN',
    'Gurugram, IN',
    'Ghaziabad, IN',
    'Bengaluru, IN',
    'Mumbai, IN'
  ];

  // Debounced search for Pickup location
  const handlePickupSearch = (val) => {
    setPickupText(val);
    setActiveInput('pickup');

    if (pickupTimeoutRef.current) clearTimeout(pickupTimeoutRef.current);

    if (!val || !val.trim()) {
      setPickupSuggestions([]);
      setIsSearchingPickup(false);
      return;
    }

    // 1. Instant local search (0ms)
    const instant = searchLocalLocations(val);
    if (instant.length > 0) {
      setPickupSuggestions(instant);
    }

    // 2. Debounced multi-tier search
    setIsSearchingPickup(true);
    pickupTimeoutRef.current = setTimeout(async () => {
      try {
        const results = await searchLocations(val);
        if (results && results.length > 0) {
          setPickupSuggestions(results);
        }
      } catch (err) {
        console.warn('[Pickup Search Error]:', err);
      } finally {
        setIsSearchingPickup(false);
      }
    }, 200);
  };

  // Debounced search for Dropoff destination
  const handleDropoffSearch = (val) => {
    setDropoffText(val);
    setActiveInput('dropoff');

    if (dropoffTimeoutRef.current) clearTimeout(dropoffTimeoutRef.current);
    if (abortControllerRef.current) abortControllerRef.current.abort();

    if (!val || !val.trim()) {
      setDropoffSuggestions([]);
      setIsSearchingDropoff(false);
      return;
    }

    // 1. Instant local search (0ms)
    const instant = searchLocalLocations(val);
    if (instant.length > 0) {
      setDropoffSuggestions(instant);
    }

    // 2. Debounced multi-tier search
    setIsSearchingDropoff(true);
    const controller = new AbortController();
    abortControllerRef.current = controller;

    dropoffTimeoutRef.current = setTimeout(async () => {
      try {
        const results = await searchLocations(val, null, controller.signal);
        if (results && results.length > 0) {
          setDropoffSuggestions(results);
        }
      } catch (err) {
        if (err.name !== 'AbortError') console.warn('[Dropoff Search Error]:', err);
      } finally {
        setIsSearchingDropoff(false);
      }
    }, 200);
  };

  const handleSelectPickup = (item) => {
    setPickupText(item.name);
    setPickupSuggestions([]);
    setActiveInput(null);
  };

  const handleSelectDropoff = (item) => {
    setDropoffText(item.name);
    setDropoffSuggestions([]);
    setActiveInput(null);
  };

  const handleSeePrices = (e) => {
    e.preventDefault();
    const p = (pickupText.trim() || 'Bennett University');
    const d = (dropoffText.trim() || 'Alpha 2 Main Market');
    const rideQuery = new URLSearchParams({ pickup: p, dropoff: d }).toString();
    const targetUrl = `/ride?${rideQuery}`;

    // Seamless auth check
    const activeRider = getCurrentRider();
    if (!activeRider) {
      navigate(`/login?redirect=${encodeURIComponent(targetUrl)}&from=pricing`);
      return;
    }

    navigate(targetUrl);
  };

  const currentRideUrl = `/ride?${new URLSearchParams({
    pickup: (pickupText || 'Bennett University').trim(),
    dropoff: (dropoffText || 'Alpha 2 Main Market').trim()
  }).toString()}`;

  // 6 Official Uber Explore Services
  const EXPLORE_SERVICES = [
    {
      id: 'ride',
      title: 'Ride',
      description: 'Go anywhere with Uber. Request a ride, hop in, and go.',
      link: '/ride',
      iconUrl: 'https://mobile-content.uber.com/launch-experience/ride.png',
      render3D: (
        <svg viewBox="0 0 120 70" className="w-full h-full drop-shadow-lg">
          <ellipse cx="60" cy="58" rx="48" ry="8" fill="rgba(0,0,0,0.5)" filter="blur(4px)" />
          {/* Car Body */}
          <path
            d="M15 44 C15 38 22 34 35 32 L46 22 C50 18 58 17 76 17 L88 23 C96 27 104 31 106 36 L108 44 C108 48 104 50 98 50 L24 50 C18 50 15 48 15 44 Z"
            fill="#e5e5e5"
          />
          {/* Windshield & Windows */}
          <path
            d="M48 24 L74 24 C82 24 88 28 90 32 L38 32 C41 27 44 24 48 24 Z"
            fill="#1f2937"
          />
          {/* Side Mirror */}
          <ellipse cx="44" cy="31" rx="4" ry="2.5" fill="#d1d5db" />
          {/* Wheels */}
          <circle cx="34" cy="50" r="9" fill="#111827" />
          <circle cx="34" cy="50" r="5" fill="#9ca3af" />
          <circle cx="86" cy="50" r="9" fill="#111827" />
          <circle cx="86" cy="50" r="5" fill="#9ca3af" />
          {/* Headlight */}
          <path d="M102 38 L106 40 L102 43 Z" fill="#60a5fa" opacity="0.9" />
        </svg>
      )
    },
    {
      id: 'reserve',
      title: 'Reserve',
      description: 'Reserve your ride in advance so you can relax on the day of your trip.',
      link: '/ride',
      iconUrl: 'https://mobile-content.uber.com/launch-experience/reserve.png',
      render3D: (
        <svg viewBox="0 0 100 80" className="w-full h-full drop-shadow-lg">
          <ellipse cx="50" cy="68" rx="35" ry="6" fill="rgba(0,0,0,0.5)" filter="blur(3px)" />
          {/* Calendar Plate */}
          <rect x="22" y="18" width="56" height="48" rx="8" fill="#ffffff" stroke="#e5e7eb" strokeWidth="2" />
          <path d="M22 26 C22 22 25 18 30 18 L70 18 C75 18 78 22 78 26 L78 30 L22 30 Z" fill="#ef4444" />
          {/* Rings */}
          <rect x="32" y="14" width="4" height="8" rx="2" fill="#374151" />
          <rect x="64" y="14" width="4" height="8" rx="2" fill="#374151" />
          {/* Calendar Grid Dots */}
          <circle cx="34" cy="40" r="2.5" fill="#9ca3af" />
          <circle cx="50" cy="40" r="2.5" fill="#9ca3af" />
          <circle cx="66" cy="40" r="2.5" fill="#9ca3af" />
          <circle cx="34" cy="52" r="2.5" fill="#9ca3af" />
          <circle cx="50" cy="52" r="2.5" fill="#ef4444" />
          <circle cx="66" cy="52" r="2.5" fill="#9ca3af" />
          {/* Floating Clock Badge */}
          <circle cx="72" cy="54" r="14" fill="#06c167" stroke="#ffffff" strokeWidth="2" />
          <path d="M72 46 L72 54 L78 57" stroke="#ffffff" strokeWidth="2" strokeLinecap="round" />
        </svg>
      )
    },
    {
      id: 'bike',
      title: 'Bike',
      description: 'Get affordable motorbike rides in minutes at your doorstep.',
      link: '/ride',
      iconUrl: 'https://mobile-content.uber.com/launch-experience/moto.png',
      render3D: (
        <svg viewBox="0 0 110 75" className="w-full h-full drop-shadow-lg">
          <ellipse cx="55" cy="64" rx="42" ry="6" fill="rgba(0,0,0,0.5)" filter="blur(3px)" />
          {/* Rear Wheel */}
          <circle cx="28" cy="50" r="12" fill="#1f2937" />
          <circle cx="28" cy="50" r="6" fill="#e5e7eb" />
          {/* Front Wheel */}
          <circle cx="82" cy="50" r="12" fill="#1f2937" />
          <circle cx="82" cy="50" r="6" fill="#e5e7eb" />
          {/* Body Frame */}
          <path d="M30 50 L48 40 L64 38 L76 30 L80 44 L54 50 Z" fill="#f97316" />
          {/* Seat & Engine */}
          <path d="M38 34 L56 34 L52 42 L36 40 Z" fill="#111827" />
          <circle cx="56" cy="46" r="6" fill="#4b5563" />
          {/* Handlebar & Windshield */}
          <path d="M72 26 L76 22 L80 23" stroke="#e5e7eb" strokeWidth="3" strokeLinecap="round" />
          {/* Helmet */}
          <ellipse cx="52" cy="22" rx="7" ry="6" fill="#3b82f6" />
        </svg>
      )
    },
    {
      id: 'intercity',
      title: 'Intercity',
      description: 'Get convenient, affordable outstation cabs anytime at your door.',
      link: '/ride',
      iconUrl: 'https://mobile-content.uber.com/launch-experience/intercity.png',
      render3D: (
        <svg viewBox="0 0 120 70" className="w-full h-full drop-shadow-lg">
          <ellipse cx="60" cy="58" rx="48" ry="7" fill="rgba(0,0,0,0.5)" filter="blur(4px)" />
          {/* Sedan Body */}
          <path
            d="M20 44 C20 38 26 34 38 32 L48 20 C54 16 64 16 82 16 L94 22 C102 26 108 30 110 36 L112 44 C112 48 108 50 102 50 L28 50 C22 50 20 48 20 44 Z"
            fill="#f3f4f6"
          />
          {/* Windows */}
          <path
            d="M50 22 L80 22 C88 22 92 26 94 30 L40 30 C43 25 46 22 50 22 Z"
            fill="#111827"
          />
          {/* Wheels */}
          <circle cx="36" cy="50" r="9" fill="#111827" />
          <circle cx="36" cy="50" r="5" fill="#d1d5db" />
          <circle cx="90" cy="50" r="9" fill="#111827" />
          <circle cx="90" cy="50" r="5" fill="#d1d5db" />
          {/* Passenger Suitcase beside car */}
          <rect x="8" y="34" width="10" height="15" rx="2" fill="#ef4444" />
          <path d="M11 34 L11 31 L15 31 L15 34" stroke="#111827" strokeWidth="1.5" fill="none" />
        </svg>
      )
    },
    {
      id: 'parcel',
      title: 'Parcel',
      description: 'Uber makes same-day item delivery easier than ever.',
      link: '/ride',
      iconUrl: 'https://mobile-content.uber.com/launch-experience/connect.png',
      render3D: (
        <svg viewBox="0 0 100 80" className="w-full h-full drop-shadow-lg">
          <ellipse cx="50" cy="68" rx="36" ry="6" fill="rgba(0,0,0,0.5)" filter="blur(3px)" />
          {/* Cardboard Box 3D Isometric */}
          {/* Top Face */}
          <polygon points="50,18 78,28 50,38 22,28" fill="#d97706" />
          {/* Left Face */}
          <polygon points="22,28 50,38 50,62 22,50" fill="#b45309" />
          {/* Right Face */}
          <polygon points="50,38 78,28 78,50 50,62" fill="#92400e" />
          {/* Tape Across Top */}
          <polygon points="46,19 54,22 54,37 46,34" fill="#fde68a" opacity="0.8" />
          {/* Tape Left Side */}
          <polygon points="46,34 54,37 54,48 46,45" fill="#fde68a" opacity="0.8" />
          {/* Express Badge */}
          <circle cx="74" cy="24" r="11" fill="#06c167" stroke="#ffffff" strokeWidth="2" />
          <path d="M70 24 L73 27 L78 21" stroke="#ffffff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      )
    },
    {
      id: 'airport',
      title: 'Airport',
      description: 'Request a ride to or from the airport with room for your luggage.',
      link: '/ride',
      iconUrl: 'https://mobile-content.uber.com/launch-experience/airport.png',
      render3D: (
        <svg viewBox="0 0 100 80" className="w-full h-full drop-shadow-lg">
          <ellipse cx="50" cy="68" rx="36" ry="6" fill="rgba(0,0,0,0.5)" filter="blur(3px)" />
          {/* Main Large Luggage */}
          <rect x="42" y="24" width="30" height="42" rx="4" fill="#94a3b8" stroke="#64748b" strokeWidth="1.5" />
          {/* Handle */}
          <path d="M50 24 L50 14 L64 14 L64 24" stroke="#334155" strokeWidth="2.5" fill="none" />
          {/* Ribs on luggage */}
          <line x1="48" y1="34" x2="66" y2="34" stroke="#64748b" strokeWidth="1.5" />
          <line x1="48" y1="44" x2="66" y2="44" stroke="#64748b" strokeWidth="1.5" />
          <line x1="48" y1="54" x2="66" y2="54" stroke="#64748b" strokeWidth="1.5" />
          {/* Wheels */}
          <circle cx="47" cy="67" r="2.5" fill="#1e293b" />
          <circle cx="67" cy="67" r="2.5" fill="#1e293b" />
          {/* Secondary Carry-on Bag */}
          <rect x="22" y="36" width="22" height="30" rx="3" fill="#0ea5e9" stroke="#0284c7" strokeWidth="1.5" />
          <path d="M28 36 L28 28 L38 28 L38 36" stroke="#0f172a" strokeWidth="2" fill="none" />
          <circle cx="27" cy="67" r="2" fill="#1e293b" />
          <circle cx="39" cy="67" r="2" fill="#1e293b" />
        </svg>
      )
    }
  ];

  return (
    <div className="min-h-screen bg-black text-white font-sans flex flex-col selection:bg-neutral-800 selection:text-white page-transition">
      {/* ============================================================== */}
      {/* 1. TOP GLOBAL UBER NAVBAR (EXACT REPLICA OF REFERENCE)         */}
      {/* ============================================================== */}
      <header className="h-16 bg-black border-b border-neutral-900/80 px-6 sm:px-12 flex items-center justify-between shrink-0 sticky top-0 z-50">
        <div className="flex items-center space-x-8">
          <Link to="/" className="text-2xl font-black tracking-tight text-white hover:opacity-90">
            Uber
          </Link>

          <nav className="hidden md:flex items-center space-x-6 text-sm font-semibold">
            <Link to="/ride" className="text-white hover:text-neutral-300 transition">
              Ride
            </Link>
            <Link to="/driver" className="text-neutral-300 hover:text-white transition">
              Drive
            </Link>
            <span className="text-neutral-400 hover:text-white cursor-pointer transition">
              Travel
            </span>
            <span className="text-neutral-400 hover:text-white cursor-pointer transition">
              Business
            </span>
            <div className="relative">
              <button
                type="button"
                onClick={() => setActiveMenu(!activeMenu)}
                className="flex items-center space-x-1 text-neutral-400 hover:text-white transition cursor-pointer"
              >
                <span>About</span>
                <ChevronDown className="w-3.5 h-3.5" />
              </button>
              {activeMenu && (
                <div className="absolute top-8 left-0 w-48 bg-neutral-900 border border-neutral-800 rounded-xl shadow-2xl py-2 z-50 animate-in fade-in duration-150">
                  <Link
                    to="/split"
                    className="block px-4 py-2 text-xs text-neutral-300 hover:bg-neutral-800 hover:text-white"
                  >
                    Interactive Demo
                  </Link>
                  <Link
                    to="/activity"
                    className="block px-4 py-2 text-xs text-neutral-300 hover:bg-neutral-800 hover:text-white"
                  >
                    Ride Activity
                  </Link>
                </div>
              )}
            </div>
          </nav>
        </div>

        {/* Right Header Navigation: 🌐 EN | Help | Log in | Sign up */}
        <div className="flex items-center space-x-4 text-xs font-semibold">
          <div className="flex items-center space-x-1.5 text-neutral-300 hover:text-white cursor-pointer transition">
            <Globe className="w-3.5 h-3.5" />
            <span>EN</span>
          </div>

          <Link to="/activity" className="text-neutral-300 hover:text-white transition">
            Help
          </Link>

          {currentRider ? (
            <Link
              to="/account"
              className="flex items-center space-x-2 bg-neutral-900 border border-neutral-800 hover:border-neutral-700 px-3 py-1.5 rounded-full transition"
            >
              <div className="w-5 h-5 rounded-full bg-white text-black font-extrabold flex items-center justify-center text-[10px]">
                {currentRider.avatar || 'RK'}
              </div>
              <span className="text-neutral-200">{currentRider.name?.split(' ')[0] || 'Account'}</span>
            </Link>
          ) : (
            <>
              <Link
                to={`/login?redirect=${encodeURIComponent(currentRideUrl)}`}
                className="text-neutral-200 hover:text-white transition px-2 py-1 font-medium"
              >
                Log in
              </Link>
              <Link
                to={`/signup?redirect=${encodeURIComponent(currentRideUrl)}`}
                className="bg-white text-black px-4 py-1.5 rounded-full font-bold hover:bg-neutral-200 transition shadow-sm"
              >
                Sign up
              </Link>
            </>
          )}
        </div>
      </header>

      {/* ============================================================== */}
      {/* 2. HERO SECTION: "GO ANYWHERE" + 2x2 PHOTO COLLAGE             */}
      {/* ============================================================== */}
      <section className="max-w-7xl mx-auto w-full px-6 sm:px-12 pt-10 pb-16 lg:pt-14 lg:pb-20 grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-14 items-center">
        {/* Left Column: Location Input & Pricing Form */}
        <div className="lg:col-span-5 space-y-6">
          {/* Location city indicator with Change City modal */}
          <div className="relative inline-flex items-center space-x-2 text-xs font-semibold text-neutral-300">
            <MapPin className="w-3.5 h-3.5 text-white shrink-0" />
            <span>{selectedCity}</span>
            <button
              type="button"
              onClick={() => setShowCityModal(!showCityModal)}
              className="text-neutral-400 hover:text-white underline underline-offset-2 transition cursor-pointer"
            >
              Change city
            </button>

            {showCityModal && (
              <div className="absolute top-7 left-0 w-52 bg-neutral-900 border border-neutral-800 rounded-xl shadow-2xl p-2 z-40 animate-in fade-in duration-150">
                <div className="text-[10px] font-bold text-neutral-400 uppercase tracking-wider px-2 py-1">
                  Select NCR Region
                </div>
                {CITIES.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => {
                      setSelectedCity(c);
                      setShowCityModal(false);
                    }}
                    className={`w-full text-left px-2.5 py-1.5 rounded-lg text-xs transition cursor-pointer ${
                      selectedCity === c ? 'bg-white text-black font-bold' : 'text-neutral-300 hover:bg-neutral-800'
                    }`}
                  >
                    {c}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Heading */}
          <h1 className="text-5xl sm:text-6xl font-black tracking-tight text-white leading-tight">
            Go anywhere
          </h1>

          {/* Time Selector Dropdown Pill */}
          <div className="relative inline-block">
            <button
              type="button"
              onClick={() => setShowPickupTimeMenu(!showPickupTimeMenu)}
              className="inline-flex items-center space-x-2 bg-neutral-900 border border-neutral-800 px-3.5 py-2 rounded-full text-xs font-bold text-neutral-200 cursor-pointer hover:bg-neutral-850 transition"
            >
              <Clock className="w-3.5 h-3.5 text-neutral-400" />
              <span>{pickupTimeOption}</span>
              <ChevronDown className="w-3.5 h-3.5 text-neutral-400" />
            </button>

            {showPickupTimeMenu && (
              <div className="absolute top-10 left-0 w-44 bg-neutral-900 border border-neutral-800 rounded-xl shadow-2xl p-1.5 z-30 animate-in fade-in duration-150">
                {['Pickup now', 'Schedule for later'].map((opt) => (
                  <button
                    key={opt}
                    type="button"
                    onClick={() => {
                      setPickupTimeOption(opt);
                      setShowPickupTimeMenu(false);
                    }}
                    className={`w-full text-left px-3 py-2 rounded-lg text-xs font-semibold transition cursor-pointer ${
                      pickupTimeOption === opt ? 'bg-white text-black' : 'text-neutral-300 hover:bg-neutral-800'
                    }`}
                  >
                    {opt}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Location inputs with light gray boxes and connector */}
          <form onSubmit={handleSeePrices} className="space-y-4 pt-1" ref={containerRef}>
            <div className="space-y-1.5 relative">
              {/* Pickup Input Card */}
              <div className="relative">
                <div className="flex items-center bg-[#eeeeee] rounded-xl px-3.5 py-3 shadow-inner group transition focus-within:ring-2 focus-within:ring-white">
                  <div className="w-2.5 h-2.5 rounded-full bg-black shrink-0 mr-3" />
                  <input
                    type="text"
                    value={pickupText}
                    onFocus={() => setActiveInput('pickup')}
                    onChange={(e) => handlePickupSearch(e.target.value)}
                    placeholder="Pickup location"
                    className="w-full bg-transparent text-sm font-semibold text-black placeholder-neutral-500 focus:outline-none"
                  />
                  {pickupText && (
                    <button
                      type="button"
                      onClick={() => {
                        setPickupText('');
                        setPickupSuggestions([]);
                      }}
                      className="p-1 text-neutral-500 hover:text-black transition cursor-pointer mr-1"
                      title="Clear"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleUseCurrentLocation}
                    title="Use Current Location"
                    className="ml-1 text-black hover:opacity-70 transition cursor-pointer shrink-0"
                  >
                    <Navigation className="w-4 h-4 fill-black" />
                  </button>
                </div>

                {/* Pickup Suggestions Dropdown */}
                {activeInput === 'pickup' && (
                  <div className="absolute top-full left-0 right-0 mt-1.5 bg-[#161616] border border-neutral-800 rounded-xl shadow-2xl z-50 overflow-hidden divide-y divide-neutral-800/80 max-h-72 overflow-y-auto animate-in fade-in duration-150">
                    <div className="px-3.5 py-2 text-[10px] font-bold text-neutral-400 uppercase tracking-wider flex items-center justify-between bg-neutral-900/90">
                      <span>{pickupText.trim() ? 'Matching Pickup Locations' : 'Suggested Locations'}</span>
                      {isSearchingPickup && <Loader2 className="w-3 h-3 animate-spin text-neutral-400" />}
                    </div>

                    {(pickupText.trim() && pickupSuggestions.length > 0
                      ? pickupSuggestions
                      : POPULAR_PICKUP
                    ).map((item) => (
                      <button
                        key={item.id || item.name}
                        type="button"
                        onClick={() => handleSelectPickup(item)}
                        className="w-full text-left px-3.5 py-2.5 hover:bg-neutral-800/90 flex items-center justify-between group transition cursor-pointer"
                      >
                        <div className="flex items-start space-x-2.5 truncate mr-2">
                          <div className="w-7 h-7 rounded-full bg-neutral-800 border border-neutral-700/80 flex items-center justify-center shrink-0 mt-0.5 group-hover:border-white/40 transition">
                            <MapPin className="w-3.5 h-3.5 text-neutral-300" />
                          </div>
                          <div className="truncate">
                            <div className="text-xs font-bold text-white truncate group-hover:text-neutral-100">
                              {item.name}
                            </div>
                            <div className="text-[11px] text-neutral-400 truncate">
                              {item.address || item.fullName}
                            </div>
                          </div>
                        </div>
                        {item.category && (
                          <span className="text-[9px] px-1.5 py-0.5 rounded bg-neutral-800 text-neutral-400 uppercase font-semibold shrink-0">
                            {item.category}
                          </span>
                        )}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Connector line */}
              <div className="w-[2px] h-3 bg-neutral-600 ml-4.5 my-0.5" />

              {/* Dropoff Input Card */}
              <div className="relative">
                <div className="flex items-center bg-[#eeeeee] rounded-xl px-3.5 py-3 shadow-inner group transition focus-within:ring-2 focus-within:ring-white">
                  <div className="w-2.5 h-2.5 rounded-[2px] bg-black shrink-0 mr-3" />
                  <input
                    type="text"
                    value={dropoffText}
                    onFocus={() => setActiveInput('dropoff')}
                    onChange={(e) => handleDropoffSearch(e.target.value)}
                    placeholder="Dropoff location"
                    className="w-full bg-transparent text-sm font-semibold text-black placeholder-neutral-500 focus:outline-none"
                  />
                  {dropoffText && (
                    <button
                      type="button"
                      onClick={() => {
                        setDropoffText('');
                        setDropoffSuggestions([]);
                      }}
                      className="p-1 text-neutral-500 hover:text-black transition cursor-pointer"
                      title="Clear"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </div>

                {/* Dropoff Suggestions Dropdown */}
                {activeInput === 'dropoff' && (
                  <div className="absolute top-full left-0 right-0 mt-1.5 bg-[#161616] border border-neutral-800 rounded-xl shadow-2xl z-50 overflow-hidden divide-y divide-neutral-800/80 max-h-72 overflow-y-auto animate-in fade-in duration-150">
                    <div className="px-3.5 py-2 text-[10px] font-bold text-neutral-400 uppercase tracking-wider flex items-center justify-between bg-neutral-900/90">
                      <span>{dropoffText.trim() ? 'Matching Destinations' : 'Popular Destinations'}</span>
                      {isSearchingDropoff && <Loader2 className="w-3 h-3 animate-spin text-neutral-400" />}
                    </div>

                    {(dropoffText.trim() && dropoffSuggestions.length > 0
                      ? dropoffSuggestions
                      : POPULAR_DROPOFF
                    ).map((item) => (
                      <button
                        key={item.id || item.name}
                        type="button"
                        onClick={() => handleSelectDropoff(item)}
                        className="w-full text-left px-3.5 py-2.5 hover:bg-neutral-800/90 flex items-center justify-between group transition cursor-pointer"
                      >
                        <div className="flex items-start space-x-2.5 truncate mr-2">
                          <div className="w-7 h-7 rounded-full bg-neutral-800 border border-neutral-700/80 flex items-center justify-center shrink-0 mt-0.5 group-hover:border-white/40 transition">
                            <MapPin className="w-3.5 h-3.5 text-neutral-300" />
                          </div>
                          <div className="truncate">
                            <div className="text-xs font-bold text-white truncate group-hover:text-neutral-100">
                              {item.name}
                            </div>
                            <div className="text-[11px] text-neutral-400 truncate">
                              {item.address || item.fullName}
                            </div>
                          </div>
                        </div>
                        {item.category && (
                          <span className="text-[9px] px-1.5 py-0.5 rounded bg-neutral-800 text-neutral-400 uppercase font-semibold shrink-0">
                            {item.category}
                          </span>
                        )}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Buttons Row: "See prices" + "Log in to check your activity" */}
            <div className="flex items-center space-x-4 pt-2">
              <button
                type="submit"
                className="px-6 py-3 rounded-lg bg-white text-black font-extrabold text-sm hover:bg-neutral-200 transition shadow-lg cursor-pointer flex items-center space-x-1.5"
              >
                <span>See prices</span>
              </button>

              <Link
                to="/login?redirect=%2Factivity"
                className="text-xs text-neutral-300 hover:text-white underline underline-offset-4 font-semibold transition"
              >
                Log in to check your activity
              </Link>
            </div>
          </form>
        </div>

        {/* Right Column: 2x2 Photo Collage + Schedule Ahead Card */}
        <div className="lg:col-span-7 flex flex-col space-y-4">
          {/* 2x2 Grid of Urban Life Photos */}
          <div className="grid grid-cols-2 gap-3 sm:gap-4">
            {/* Top Left: Night city conversation near cab */}
            <div className="h-44 sm:h-52 rounded-2xl overflow-hidden bg-neutral-900 border border-neutral-800/80 relative shadow-md group">
              <img
                src="https://images.unsplash.com/photo-1519501025264-65ba15a82390?auto=format&fit=crop&w=700&q=80"
                alt="City Night Ride"
                className="w-full h-full object-cover group-hover:scale-105 transition duration-700 opacity-90"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/40 via-transparent to-transparent" />
            </div>

            {/* Top Right: Professional using phone in city */}
            <div className="h-44 sm:h-52 rounded-2xl overflow-hidden bg-neutral-900 border border-neutral-800/80 relative shadow-md group">
              <img
                src="https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&w=700&q=80"
                alt="Commuter with smartphone"
                className="w-full h-full object-cover group-hover:scale-105 transition duration-700 opacity-90"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/40 via-transparent to-transparent" />
            </div>

            {/* Bottom Left: Scooter / delivery rider on city street */}
            <div className="h-44 sm:h-52 rounded-2xl overflow-hidden bg-neutral-900 border border-neutral-800/80 relative shadow-md group">
              <img
                src="https://images.unsplash.com/photo-1558981403-c5f9899a28bc?auto=format&fit=crop&w=700&q=80"
                alt="City Scooter Commute"
                className="w-full h-full object-cover group-hover:scale-105 transition duration-700 opacity-90"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/40 via-transparent to-transparent" />
            </div>

            {/* Bottom Right: Friends hailing cab / laughing in city sunlight */}
            <div className="h-44 sm:h-52 rounded-2xl overflow-hidden bg-neutral-900 border border-neutral-800/80 relative shadow-md group">
              <img
                src="https://images.unsplash.com/photo-1529156069898-49953e39b3ac?auto=format&fit=crop&w=700&q=80"
                alt="Friends in the city"
                className="w-full h-full object-cover group-hover:scale-105 transition duration-700 opacity-90"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/40 via-transparent to-transparent" />
            </div>
          </div>

          {/* Schedule Ahead Floating Card (Matches Screenshot) */}
          <div className="p-4 sm:p-5 rounded-2xl bg-[#141414] border border-neutral-800/90 shadow-xl flex items-center justify-between">
            <div>
              <div className="text-sm font-bold text-white tracking-tight">Ready to travel?</div>
              <div className="text-xs text-neutral-400 mt-0.5">Plan rides anytime across Delhi-NCR</div>
            </div>
            <Link
              to="/ride"
              className="px-4 py-2 bg-[#eeeeee] hover:bg-white text-black text-xs font-bold rounded-full transition shadow cursor-pointer shrink-0"
            >
              Schedule ahead
            </Link>
          </div>
        </div>
      </section>

      {/* ============================================================== */}
      {/* 3. "EXPLORE WHAT YOU CAN DO WITH UBER" - 6 OFFICIAL CARDS      */}
      {/* ============================================================== */}
      <section className="max-w-7xl mx-auto w-full px-6 sm:px-12 py-8 lg:py-12 border-t border-neutral-900/80">
        <h2 className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight mb-8">
          Explore what you can do with Uber
        </h2>

        {/* 3x2 Grid matching the reference image exactly */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {EXPLORE_SERVICES.map((srv) => (
            <div
              key={srv.id}
              className="bg-[#141414] hover:bg-[#1a1a1a] transition-all duration-200 rounded-2xl p-6 border border-neutral-800/90 flex flex-col justify-between min-h-[190px] relative overflow-hidden group shadow-md"
            >
              {/* Text on left, 3D Graphic on right */}
              <div className="flex justify-between items-start">
                <div className="space-y-1.5 max-w-[62%]">
                  <h3 className="text-base font-extrabold text-white tracking-tight">{srv.title}</h3>
                  <p className="text-xs text-neutral-400 leading-relaxed font-normal">
                    {srv.description}
                  </p>
                </div>

                {/* 3D Graphic Container with official asset + vector fallback */}
                <div className="w-24 h-20 shrink-0 flex items-center justify-center -mr-2 -mt-1 group-hover:scale-105 transition-transform duration-300">
                  {srv.render3D}
                </div>
              </div>

              {/* Bottom Details Button */}
              <div className="pt-4">
                <Link
                  to={srv.link}
                  className="inline-block px-4 py-2 rounded-full bg-white hover:bg-neutral-200 text-black text-xs font-bold transition shadow cursor-pointer"
                >
                  Details
                </Link>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* ============================================================== */}
      {/* 4. SIGNATURE GREEN BOTTOM ACCENT BAR                           */}
      {/* ============================================================== */}
      <div className="w-full flex items-center justify-center pt-8 pb-12">
        <div className="w-1 h-14 bg-[#06C167] rounded-full shadow-[0_0_12px_#06C167]" />
      </div>
    </div>
  );
}
