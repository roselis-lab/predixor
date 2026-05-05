import { describe, it, expect, beforeEach } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { GraphProvider, useGraphStore } from '../lib/store';
import { NodeDetailPanel } from '../components/configure/NodeDetailPanel';
import i18n from '../lib/i18n';

type Store = ReturnType<typeof useGraphStore>;

function renderWithStore(
  seed: (store: Store) => void,
  nodeId: string
): { store: { current: Store } } {
  const storeRef: { current: Store | null } = { current: null };

  function Capture() {
    storeRef.current = useGraphStore();
    return null;
  }

  render(
    <GraphProvider>
      <Capture />
      <NodeDetailPanel nodeId={nodeId} />
    </GraphProvider>
  );

  act(() => {
    seed(storeRef.current!);
  });

  return { store: storeRef as { current: Store } };
}

describe('NodeDetailPanel Description and Source fields', () => {
  beforeEach(async () => {
    await i18n.changeLanguage('en');
  });

  it('renders existing node Source (comment)', () => {
    renderWithStore((store) => {
      store.addNode({
        node_id: 'n1',
        object_type_id: 'agent',
        name: 'Agent One',
        description: '',
        comment: 'node-x',
      });
    }, 'n1');

    expect(screen.getByText('node-x')).toBeInTheDocument();
  });

  it('calls updateNode when the user edits Source', () => {
    const { store } = renderWithStore((s) => {
      s.addNode({
        node_id: 'n1',
        object_type_id: 'agent',
        name: 'Agent One',
        description: '',
        comment: 'old comment',
      });
    }, 'n1');

    fireEvent.click(screen.getByText('old comment'));

    const textarea = screen.getByRole('textbox', {
      name: /source/i,
    }) as HTMLTextAreaElement;
    fireEvent.change(textarea, { target: { value: 'new comment' } });
    fireEvent.blur(textarea);

    expect(store.current.draft.nodes[0].comment).toBe('new comment');
  });

  it('renders existing node Description', () => {
    renderWithStore((store) => {
      store.addNode({
        node_id: 'n1',
        object_type_id: 'agent',
        name: 'Agent One',
        description: 'describe-me',
      });
    }, 'n1');

    expect(screen.getByText('describe-me')).toBeInTheDocument();
  });

  it('calls updateNode when the user edits Description', () => {
    const { store } = renderWithStore((s) => {
      s.addNode({
        node_id: 'n1',
        object_type_id: 'agent',
        name: 'Agent One',
        description: 'old desc',
      });
    }, 'n1');

    fireEvent.click(screen.getByText('old desc'));

    const textarea = screen.getByRole('textbox', {
      name: /description/i,
    }) as HTMLTextAreaElement;
    fireEvent.change(textarea, { target: { value: 'new desc' } });
    fireEvent.blur(textarea);

    expect(store.current.draft.nodes[0].description).toBe('new desc');
  });

  it('renders existing edge Source (comment)', () => {
    renderWithStore((store) => {
      store.addNode({
        node_id: 'n1',
        object_type_id: 'agent',
        name: 'Agent One',
        description: '',
      });
      store.addNode({
        node_id: 'n2',
        object_type_id: 'agent',
        name: 'Agent Two',
        description: '',
      });
      store.addEdge({
        edge_id: 'e1',
        from_node_id: 'n1',
        to_node_id: 'n2',
        comment: 'edge-x',
      });
    }, 'n1');

    expect(screen.getByText('edge-x')).toBeInTheDocument();
  });

  it('renders existing edge Description', () => {
    renderWithStore((store) => {
      store.addNode({
        node_id: 'n1',
        object_type_id: 'agent',
        name: 'Agent One',
        description: '',
      });
      store.addNode({
        node_id: 'n2',
        object_type_id: 'agent',
        name: 'Agent Two',
        description: '',
      });
      store.addEdge({
        edge_id: 'e1',
        from_node_id: 'n1',
        to_node_id: 'n2',
        description: 'edge-desc',
      });
    }, 'n1');

    expect(screen.getByText('edge-desc')).toBeInTheDocument();
  });
});
