import type { ContainerComponent } from '@/data/types';

/** Names of the container components as shown on the Digital EIR. */
export const COMPONENT_LABEL: Record<ContainerComponent, string> = {
  roof: 'Roof',
  front: 'Front (end wall)',
  left: 'Left side',
  doors: 'Doors',
  right: 'Right side',
  floor: 'Floor',
  understructure: 'Understructure',
  corner_posts: 'Corner posts',
};

const third = (v: number, a: string, b: string, c: string) => (v < 0.34 ? a : v > 0.66 ? c : b);

/**
 * Plain-language position of a damage mark. x and y are fractions (0–1) of the component as drawn on the
 * container diagram; for corner posts, rectIndex names the post. Used when a surveyor taps the diagram and
 * when demo damages are seeded, so the wording always matches where the marker is drawn.
 */
export function describeLocation(component: ContainerComponent, x: number, y: number, rectIndex = 0): string {
  switch (component) {
    case 'left':
    case 'right':
      return `${COMPONENT_LABEL[component]} – ${third(x, 'front end', 'middle', 'door end')}, ${third(y, 'upper', 'mid-height', 'lower')}`;
    case 'roof':
    case 'floor':
    case 'understructure':
      return `${COMPONENT_LABEL[component]} – ${third(x, 'front end', 'middle', 'door end')}, ${third(y, 'left', 'centre', 'right')}`;
    case 'front':
    case 'doors':
      return `${COMPONENT_LABEL[component]} – ${third(x, 'left', 'centre', 'right')}, ${third(y, 'top', 'middle', 'bottom')}`;
    case 'corner_posts':
      return `Corner post – ${['front left', 'door-end left', 'front right', 'door-end right'][rectIndex] ?? 'unspecified'}, ${third(y, 'top', 'middle', 'bottom')}`;
  }
}
