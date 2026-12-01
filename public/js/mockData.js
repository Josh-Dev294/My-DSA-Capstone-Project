export const mockEvents = [
  {
    id: "lagos-jazz-night",
    title: "Lagos Jazz Night",
    city: "Lagos",
    venue: "Freedom Park",
    date: "2027-05-01T19:00:00.000Z",
    status: "published",
    tiers: [
      { id: "lagos-jazz-general", name: "General", priceCents: 250000, capacity: 80, sold: 24 },
      { id: "lagos-jazz-vip", name: "VIP", priceCents: 500000, capacity: 20, sold: 20 }
    ]
  },
  {
    id: "abuja-art-fair",
    title: "Abuja Art and Makers Fair",
    city: "Abuja",
    venue: "Unity Centre",
    date: "2027-05-08T10:00:00.000Z",
    status: "published",
    tiers: [
      { id: "abuja-art-standard", name: "Standard", priceCents: 150000, capacity: 120, sold: 45 },
      { id: "abuja-art-family", name: "Family pass", priceCents: 400000, capacity: 30, sold: 8 }
    ]
  },
  {
    id: "ibadan-food-festival",
    title: "Ibadan Food and Music Festival",
    city: "Ibadan",
    venue: "Agodi Gardens",
    date: "2027-05-15T13:00:00.000Z",
    status: "published",
    tiers: [
      { id: "ibadan-food-general", name: "General", priceCents: 250000, capacity: 100, sold: 100 }
    ]
  },
  {
    id: "lagos-tech-community",
    title: "Lagos Tech Community Meetup",
    city: "Lagos",
    venue: "The Civic Hub",
    date: "2027-05-01T16:30:00.000Z",
    status: "published",
    tiers: [
      { id: "lagos-tech-general", name: "General", priceCents: 0, capacity: 60, sold: 12 }
    ]
  }
];
