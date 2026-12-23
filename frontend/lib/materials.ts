/** Material categories as the API names them, with display labels. */
export const categoryLabels: Record<string, string> = {
  paper: 'Paper',
  cardboard: 'Cardboard',
  plastic: 'Plastic',
  metal: 'Metal',
  glass: 'Glass',
  mixed: 'Mixed scrap',
  other: 'Other',
  'copper-scrap': 'Copper scrap',
  'electronic-battery': 'Batteries',
  'ram-storage': 'RAM / storage',
  'integrated-circuits': 'Circuit boards',
  'ewaste-cables': 'E-waste cables',
};
export const categoryLabel = (slug: string) =>
  categoryLabels[slug] ?? slug.replace(/-/g, ' ').replace(/^\w/, (c) => c.toUpperCase());

/** Categories a collector lists as known material (no AI check). */
export const knownCategories = ['paper', 'cardboard', 'plastic', 'metal', 'glass', 'other'] as const;
/** Categories a processed lot can be split into: everything except mixed. */
export const segregatedCategories = [
  'paper',
  'cardboard',
  'plastic',
  'metal',
  'glass',
  'copper-scrap',
  'electronic-battery',
  'ram-storage',
  'integrated-circuits',
  'ewaste-cables',
  'other',
] as const;
export const shopCategories = [...segregatedCategories, 'mixed'] as const;

export const conditions = ['intact', 'damaged', 'broken', 'corroded', 'burnt', 'unknown'] as const;

/** E-waste device hints that help the photo check; the AI decides the final category. */
export const ewasteKinds: Array<{ label: string; category: string }> = [
  { label: 'Phone', category: 'other' },
  { label: 'Laptop', category: 'other' },
  { label: 'Computer Parts', category: 'ram-storage' },
  { label: 'PCB', category: 'integrated-circuits' },
  { label: 'Cable / Wire', category: 'ewaste-cables' },
  { label: 'Battery', category: 'electronic-battery' },
  { label: 'Appliance', category: 'other' },
  { label: 'Mixed Electronics', category: 'other' },
];

interface Rate {
  name: string;
  rate: number;
  image: string;
  unit?: 'kg' | 'piece';
}
/** The local collection rate card (supplied 29 Sep 2026). */
export const rateCard: Array<{ id: string; name: string; image: string; alt: string; rates: Rate[] }> = [
  {
    id: 'paper',
    name: 'Paper & cardboard',
    image: '/images/material-rates/paper-scrap.png',
    alt: 'Sorted recyclable paper, cardboard, books and newspapers',
    rates: [
      { name: 'Newspaper', rate: 13, image: 'newspaper' },
      { name: 'Carton', rate: 12, image: 'carton' },
      { name: 'Books', rate: 12, image: 'books' },
      { name: 'Grey Board', rate: 3, image: 'grey-board' },
      { name: 'Copy', rate: 12, image: 'copy' },
      { name: 'Magazines', rate: 10, image: 'magazines' },
      { name: 'Record Paper', rate: 12, image: 'record-paper' },
      { name: 'White Paper', rate: 12, image: 'white-paper' },
      { name: 'Used Beverage Carton', rate: 5, image: 'used-beverage-carton' },
    ],
  },
  {
    id: 'metal',
    name: 'Metal',
    image: '/images/material-rates/metal-scrap.png',
    alt: 'Sorted recyclable iron, steel, aluminium, brass and copper scrap',
    rates: [
      { name: 'Iron', rate: 25, image: 'iron' },
      { name: 'Tin', rate: 20, image: 'tin' },
      { name: 'Aluminium', rate: 150, image: 'aluminium' },
      { name: 'Steel', rate: 45, image: 'steel' },
      { name: 'Brass', rate: 450, image: 'brass' },
      { name: 'Copper', rate: 600, image: 'copper' },
      { name: 'Casting Aluminium', rate: 140, image: 'casting-aluminium' },
      { name: 'Copper Wire', rate: 60, image: 'copper-wire' },
      { name: 'Aluminium Wire', rate: 18, image: 'aluminium-wire' },
      { name: 'Beverage Cans — Aluminium', rate: 120, image: 'beverage-cans-aluminium' },
      { name: 'Inverter Battery', rate: 80, image: 'inverter-battery' },
    ],
  },
  {
    id: 'e-waste',
    name: 'E-waste & appliances',
    image: '/images/material-rates/ewaste-scrap.jpg',
    alt: 'Sorted electronic waste including a monitor, keyboard and cables',
    rates: [
      { name: 'Microwave', rate: 150, image: 'microwave', unit: 'piece' },
      { name: 'E-waste', rate: 15, image: 'e-waste' },
      { name: 'Cooler (Tin)', rate: 15, image: 'cooler-tin' },
      { name: 'Cooler (Plastic/Fibre)', rate: 10, image: 'cooler-plastic-fibre' },
      { name: 'AC (2 Ton)', rate: 3000, image: 'ac-2-ton', unit: 'piece' },
      { name: 'AC (1.5 Ton)', rate: 2500, image: 'ac-1-5-ton', unit: 'piece' },
      { name: 'AC (1 Ton)', rate: 2000, image: 'ac-1-ton', unit: 'piece' },
      { name: 'Geyser', rate: 150, image: 'geyser', unit: 'piece' },
      { name: 'Laptop', rate: 200, image: 'laptop', unit: 'piece' },
      { name: 'Television (CRT)', rate: 100, image: 'television-crt', unit: 'piece' },
      { name: 'Monitor (CRT)', rate: 200, image: 'monitor-crt', unit: 'piece' },
      { name: 'Refrigerator (Double Door)', rate: 400, image: 'refrigerator-double-door', unit: 'piece' },
      { name: 'Refrigerator (Single Door)', rate: 300, image: 'refrigerator-single-door', unit: 'piece' },
      { name: 'Washing Machine', rate: 400, image: 'washing-machine', unit: 'piece' },
      { name: 'UPS (with battery)', rate: 200, image: 'ups-with-battery', unit: 'piece' },
      { name: 'Inverter Battery', rate: 80, image: 'inverter-battery-ewaste' },
      { name: 'Printer', rate: 20, image: 'printer' },
      { name: 'CPU', rate: 250, image: 'cpu', unit: 'piece' },
    ],
  },
];
