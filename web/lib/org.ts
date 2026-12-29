export const ORG = {
  name: "Ridlan AI Foundation",
  project: "Project Chetna",
  url: "https://projectchetna.in",
  email: "projectchetna.in@gmail.com",
  address: "A/52 Valmiki Nagar, Sion Koliwada, Mumbai, Maharashtra 400037, India",
  response: "1–2 business days",
};

export const TOPICS = {
  partnership: "Business partnership",
  csr: "CSR and wellness programmes",
  demo: "Product demo",
  general: "General questions",
} as const;
export type Topic = keyof typeof TOPICS;

export function contactMailto(f: { name: string; email: string; org: string; topic: Topic; message: string }) {
  const subject = `FaceHealth AI: ${TOPICS[f.topic]}`;
  const body = [`Name: ${f.name}`, `Email: ${f.email}`, `Organisation: ${f.org || "-"}`, "", f.message].join("\n");
  return `mailto:${ORG.email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

export const USE_CASES: {
  id: string;
  title: string;
  short: string;
  who: string;
  how: string;
  metrics: string[];
  topic: Topic;
}[] = [
  {
    id: "corporate",
    title: "Corporate wellness",
    short: "Voluntary check-ins that help employees notice stress and take timely breaks.",
    who: "HR teams and CSR programmes",
    how: "Employees open a link on their laptop or phone and check in during the workday.",
    metrics: ["Stress score", "Mental wellness", "Heart rate"],
    topic: "csr",
  },
  {
    id: "fitness",
    title: "Fitness",
    short: "Quick recovery check-ins before or after a session, with no wearable needed.",
    who: "Gyms, studios and personal trainers",
    how: "Members scan before training and again after cooling down to compare recovery.",
    metrics: ["Heart rate", "RMSSD", "Respiratory rate"],
    topic: "partnership",
  },
  {
    id: "apps",
    title: "Apps",
    short: "A camera-based check-in feature that runs in the browser.",
    who: "Wellness and lifestyle app teams",
    how: "A scan link or embedded flow adds a daily check-in to an existing product.",
    metrics: ["General wellness", "Heart rate", "Capture quality"],
    topic: "partnership",
  },
  {
    id: "hospitality",
    title: "Hospitality",
    short: "A short guest wellness experience at the start of a stay or treatment.",
    who: "Hotels, spas and retreats",
    how: "Guests scan on arrival and again before leaving to see how they have unwound.",
    metrics: ["Stress score", "Respiratory rate", "General wellness"],
    topic: "demo",
  },
  {
    id: "events",
    title: "Events",
    short: "A 30-second interactive demo that visitors can try on a phone or laptop.",
    who: "Event organisers and kiosk operators",
    how: "Visitors scan a QR code and try it on their own phone in under a minute.",
    metrics: ["Heart rate", "General wellness", "Capture quality"],
    topic: "demo",
  },
];
