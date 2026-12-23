import type { ReadKind } from "@/lib/seedmill/read";

/** Something to try in each language that can be read. */
export const SAMPLES: readonly { id: Exclude<ReadKind, "jsonschema" | "seedmill">; label: string; text: string }[] = [
  {
    id: "sql",
    label: "SQL",
    text: `CREATE TABLE growers (
  id         SERIAL PRIMARY KEY,
  full_name  VARCHAR(80) NOT NULL,
  email      TEXT UNIQUE,
  joined_on  DATE NOT NULL,
  rating     NUMERIC(2,1) CHECK (rating BETWEEN 1 AND 5)
);

CREATE TABLE parcels (
  id         UUID PRIMARY KEY,
  grower_id  INT NOT NULL REFERENCES growers (id),
  crop       TEXT CHECK (crop IN ('kale', 'leek', 'radish')),
  weight_kg  DECIMAL(6,2),
  sent_at    TIMESTAMP
);`,
  },
  {
    id: "csv",
    label: "CSV",
    text: `sku,product,price,in_stock,shelf,added_on
RAD-001,"Radish, round and red",2.40,true,A,2026-02-11
CAR-014,Carrot that points down,1.95,true,B,2026-02-13
LEE-102,Leek with a haircut,3.10,false,A,2026-03-02
KAL-007,"Kale, unironed",2.75,true,C,2026-03-05
BEE-020,Beetroot for white shirts,2.20,false,B,2026-03-09
PEA-033,Peas in good company,1.60,true,A,2026-03-14`,
  },
  {
    id: "json",
    label: "JSON",
    text: `[
  { "station": "Hilltop", "lat": 52.08, "lon": 5.31, "temperature": 18.4, "humidity": 61, "read_at": "2026-05-01T06:00:00Z" },
  { "station": "Hilltop", "lat": 52.08, "lon": 5.31, "temperature": 19.1, "humidity": 58, "read_at": "2026-05-01T06:15:00Z" },
  { "station": "Greenhouse", "lat": 52.11, "lon": 5.28, "temperature": 27.6, "humidity": 83, "read_at": "2026-05-01T06:00:00Z" },
  { "station": "Compost heap", "lat": 52.1, "lon": 5.29, "temperature": 54.2, "humidity": null, "read_at": "2026-05-01T06:15:00Z" }
]`,
  },
  {
    id: "typescript",
    label: "TypeScript",
    text: `interface Subscriber {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  plan: "window box" | "allotment" | "orchard";
  newsletter: boolean;
  joinedAt: Date;
  phone?: string;
}`,
  },
  {
    id: "prisma",
    label: "Prisma",
    text: `model Garden {
  id      Int     @id @default(autoincrement())
  name    String
  city    String
  beds    Bed[]
}

model Bed {
  id        String   @id @default(uuid())
  garden    Garden   @relation(fields: [gardenId], references: [id])
  gardenId  Int
  crop      String
  plants    Int
  sownAt    DateTime
}`,
  },
];

export const sampleOf = (id: string): string => SAMPLES.find((sample) => sample.id === id)?.text ?? "";
