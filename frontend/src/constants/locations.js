export const LOCATIONS = [
  {
    id: 'bennett_uni',
    name: 'Bennett University',
    address: 'Plot No 8-11, TechZone II, Greater Noida, UP',
    lat: 28.4506,
    lng: 77.5839
  },
  {
    id: 'alpha_2_market',
    name: 'Alpha 2 Main Market',
    address: 'Block F, Sector Alpha II, Greater Noida, UP',
    discount: '59% off select trips',
    lat: 28.4735,
    lng: 77.5132
  },
  {
    id: 'stringing_shop',
    name: 'The stringing shop/sports shop',
    address: 'C-263, P3 Rd, Block C, Phi III, Greater Noida, UP',
    discount: '57% off select trips',
    lat: 28.4682,
    lng: 77.5255
  },
  {
    id: 'pari_chowk',
    name: 'Pari Chowk Metro Station',
    address: 'Knowledge Park I, Greater Noida, UP',
    discount: '50% off select trips',
    lat: 28.4635,
    lng: 77.5188
  },
  {
    id: 'grand_venice',
    name: 'The Grand Venice Mall',
    address: 'Plot No SH3, Site IV, Pari Chowk, Greater Noida, UP',
    discount: '55% off select trips',
    lat: 28.4611,
    lng: 77.5290
  },
  {
    id: 'noida_62',
    name: 'Noida Sector 62',
    address: 'Electronic City, Noida, Uttar Pradesh',
    discount: '45% off select trips',
    lat: 28.6280,
    lng: 77.3649
  },
  {
    id: 'cp',
    name: 'Connaught Place',
    address: 'Inner Circle, New Delhi',
    discount: '35% off select trips',
    lat: 28.6315,
    lng: 77.2167
  },
  {
    id: 'india_gate',
    name: 'India Gate',
    address: 'Rajpath, India Gate, New Delhi',
    discount: '30% off select trips',
    lat: 28.6129,
    lng: 77.2295
  },
  {
    id: 'airport_t3',
    name: 'IGI Airport Terminal 3',
    address: 'Indira Gandhi International Airport, New Delhi',
    discount: '25% off select trips',
    lat: 28.5562,
    lng: 77.1000
  }
];

export const VEHICLE_TIERS = [
  {
    id: 'bike_saver',
    name: 'Bike Saver',
    badge: 'Faster',
    badgeColor: 'bg-blue-600 text-white',
    promoBadge: '₹50.00 off',
    tagline: 'Fastest in traffic, solo ride',
    multiplier: 0.38,
    capacity: 1,
    vehicleType: 'moto',
    etaOffset: 0,
    etaText: '5 min',
    image: 'https://d1a3f4spazzrp4.cloudfront.net/car-types/haloView/UberMoto.png'
  },
  {
    id: 'uber_auto',
    name: 'Auto',
    badge: 'Affordable',
    badgeColor: 'bg-red-600/90 text-white',
    promoBadge: null,
    tagline: 'No bargaining, doorstep pickup',
    multiplier: 0.62,
    capacity: 3,
    vehicleType: 'auto',
    etaOffset: 2,
    etaText: '7 min',
    image: 'https://d1a3f4spazzrp4.cloudfront.net/car-types/haloView/UberAuto.png'
  },
  {
    id: 'uber_go',
    name: 'Uber Go AC',
    badge: 'AC',
    badgeColor: 'bg-neutral-700 text-neutral-200',
    promoBadge: null,
    tagline: 'Affordable, compact rides',
    multiplier: 1.0,
    capacity: 4,
    vehicleType: 'car',
    etaOffset: 4,
    etaText: '11 min',
    image: 'https://d1a3f4spazzrp4.cloudfront.net/car-types/haloView/UberGo.png'
  },
  {
    id: 'uber_premier',
    name: 'Premier',
    badge: 'Top Rated',
    badgeColor: 'bg-amber-600/90 text-white',
    promoBadge: null,
    tagline: 'Comfortable sedans, top-rated drivers',
    multiplier: 1.35,
    capacity: 4,
    vehicleType: 'car',
    etaOffset: 7,
    etaText: '14 min',
    image: 'https://d1a3f4spazzrp4.cloudfront.net/car-types/haloView/UberPremier.png'
  }
];
