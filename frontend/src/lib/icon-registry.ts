// Maps an icon token (a string stored on ObjectType.icon, AccessSelector
// targets, etc.) to a Lucide React component. The registry is the *only* place
// in the frontend that hardcodes icon identities — adding a new object type
// never requires editing this file unless its admin chose a token we don't
// ship yet, in which case the UI falls back to `Box` and the type is still
// fully functional.
//
// Tokens use kebab-case to mirror Lucide's published icon names; the value is
// the corresponding PascalCase component re-exported by `lucide-react`.

import {
  Bot,
  Server,
  Wrench,
  Database,
  Globe2,
  Shield,
  Key,
  Lock,
  Network,
  Cloud,
  Code,
  Package,
  Layers,
  Cpu,
  HardDrive,
  Terminal,
  FileText,
  Folder,
  MessageSquare,
  User,
  Users,
  Box,
  ArrowRight,
  type LucideIcon,
} from "lucide-react";

const ICON_REGISTRY: Record<string, LucideIcon> = {
  bot: Bot,
  server: Server,
  wrench: Wrench,
  database: Database,
  globe: Globe2,
  shield: Shield,
  key: Key,
  lock: Lock,
  network: Network,
  cloud: Cloud,
  code: Code,
  package: Package,
  layers: Layers,
  cpu: Cpu,
  "hard-drive": HardDrive,
  terminal: Terminal,
  file: FileText,
  folder: Folder,
  message: MessageSquare,
  user: User,
  users: Users,
  // Synthetic kinds used by ControlsView for "edge" / "system" rows.
  edge: ArrowRight,
  system: Globe2,
};

const DEFAULT_ICON: LucideIcon = Box;

/** Resolve an icon token to a component. Unknown tokens return the default Box icon. */
export function getIcon(token: string | null | undefined): LucideIcon {
  if (!token) return DEFAULT_ICON;
  return ICON_REGISTRY[token] ?? DEFAULT_ICON;
}

/** Token list — useful if you build an admin UI for picking icons. */
export const KNOWN_ICON_TOKENS = Object.keys(ICON_REGISTRY).sort();
