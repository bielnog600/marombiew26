import "@testing-library/jest-dom";
import { vi } from "vitest";

// "Refeição livre" (XP) usa React Query; as telas de dieta são testadas sem QueryClient.
vi.mock("@/components/xp/FreeMealCard", () => ({ default: () => null }));

Object.defineProperty(window, "matchMedia", {
  writable: true,
  value: (query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => {},
  }),
});
