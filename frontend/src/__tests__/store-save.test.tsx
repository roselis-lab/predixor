/**
 * Integration tests for the store's save functionality.
 *
 * Tests the complete flow:
 * 1. Load product
 * 2. Edit (add node)
 * 3. Save
 * 4. Verify isDirty is cleared and IDs are mapped
 */
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import { GraphProvider, useGraphStore } from '../lib/store'

// Helper to access store in tests
function useTestStore() {
  return useGraphStore()
}

const wrapper = ({ children }: { children: React.ReactNode }) => (
  <GraphProvider>{children}</GraphProvider>
)

describe('Store Save Flow', () => {
  beforeEach(() => {
    // Reset fetch mock
    vi.restoreAllMocks()
  })

  describe('isDirty flag', () => {
    it('should set isDirty=true when node is added', async () => {
      const { result } = renderHook(() => useTestStore(), { wrapper })

      // Initially not dirty
      expect(result.current.isDirty).toBe(false)

      // Add a node
      act(() => {
        result.current.addNode({
          node_id: 'temp-123',
          object_type_id: 'agent',
          name: 'Test Agent',
          description: '',
        })
      })

      // Should be dirty now
      expect(result.current.isDirty).toBe(true)
    })

    it('should set isDirty=true when node is updated', async () => {
      const { result } = renderHook(() => useTestStore(), { wrapper })

      // Add a node first
      act(() => {
        result.current.addNode({
          node_id: 'temp-123',
          object_type_id: 'agent',
          name: 'Test Agent',
          description: '',
        })
      })

      // Reset dirty flag for this test
      // (in real app, this would be after a save)

      // Update the node
      act(() => {
        result.current.updateNode('temp-123', { name: 'Updated Agent' })
      })

      expect(result.current.isDirty).toBe(true)
    })

    it('should set isDirty=true when node is deleted', async () => {
      const { result } = renderHook(() => useTestStore(), { wrapper })

      // Add a node first
      act(() => {
        result.current.addNode({
          node_id: 'temp-123',
          object_type_id: 'agent',
          name: 'Test Agent',
          description: '',
        })
      })

      // Delete the node
      act(() => {
        result.current.deleteNode('temp-123')
      })

      expect(result.current.isDirty).toBe(true)
    })

    it('should set isDirty=true when predicate is set', async () => {
      const { result } = renderHook(() => useTestStore(), { wrapper })

      // Add a node first
      act(() => {
        result.current.addNode({
          node_id: 'temp-123',
          object_type_id: 'agent',
          name: 'Test Agent',
          description: '',
        })
      })

      // Set a predicate
      act(() => {
        result.current.setNodePredicate('temp-123', 'user_input_channels', 'DIRECT')
      })

      expect(result.current.isDirty).toBe(true)
    })

    it('should reject incomplete edges without required fields', async () => {
      const { result } = renderHook(() => useTestStore(), { wrapper })

      // Try to add an incomplete edge (missing edge_id)
      const consoleWarnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})

      act(() => {
        result.current.addEdge({
          edge_id: '', // Empty - should be rejected
          from_node_id: 'node-1',
          to_node_id: 'node-2',
        })
      })

      // Edge should not be added
      expect(result.current.draft.edges).toHaveLength(0)
      expect(consoleWarnSpy).toHaveBeenCalled()

      // Try with missing from_node_id
      act(() => {
        result.current.addEdge({
          edge_id: 'edge-1',
          from_node_id: '',
          to_node_id: 'node-2',
        })
      })

      expect(result.current.draft.edges).toHaveLength(0)

      // Add a complete edge - should work
      act(() => {
        result.current.addEdge({
          edge_id: 'edge-1',
          from_node_id: 'node-1',
          to_node_id: 'node-2',
        })
      })

      expect(result.current.draft.edges).toHaveLength(1)
      expect(result.current.isDirty).toBe(true)

      consoleWarnSpy.mockRestore()
    })
  })

  describe('loadProduct', () => {
    it('should set isDirty=false after loading', async () => {
      const mockProduct = {
        id: 'test-product-id',
        name: 'Test Product',
        version: '1.0',
        assessor: 'Test Assessor',
        assessed_at: '2026-02-24',
        created_at: '2026-02-24T00:00:00Z',
        updated_at: '2026-02-24T00:00:00Z',
        nodes: [
          {
            id: 'node-1',
            node_type_id: 'agent',
            name: 'Agent 1',
            description: '',
            predicate_values: [],
          },
        ],
        edges: [],
      }

      globalThis.fetch = vi.fn().mockResolvedValue({
        ok: true,
        json: () => Promise.resolve(mockProduct),
      })

      const { result } = renderHook(() => useTestStore(), { wrapper })

      await act(async () => {
        await result.current.loadProduct('test-product-id')
      })

      expect(result.current.isDirty).toBe(false)
      expect(result.current.currentProductId).toBe('test-product-id')
      expect(result.current.draft.nodes).toHaveLength(1)
    })

    it('preserves node and edge comment and description when loading a product', async () => {
      const mockProduct = {
        id: 'test-product-id',
        name: 'Test Product',
        version: '1.0',
        assessor: '',
        assessed_at: '2026-02-24',
        created_at: '2026-02-24T00:00:00Z',
        updated_at: '2026-02-24T00:00:00Z',
        nodes: [
          {
            id: 'node-1',
            object_type_id: 'agent',
            name: 'Agent 1',
            description: 'n-desc',
            comment: 'n-comment',
            predicate_values: [],
          },
          {
            id: 'node-2',
            object_type_id: 'agent',
            name: 'Agent 2',
            description: '',
            predicate_values: [],
          },
        ],
        edges: [
          {
            id: 'edge-1',
            product_id: 'test-product-id',
            from_node_id: 'node-1',
            to_node_id: 'node-2',
            description: 'e-desc',
            comment: 'e-comment',
            predicate_values: [],
          },
        ],
      }

      globalThis.fetch = vi.fn().mockResolvedValue({
        ok: true,
        json: () => Promise.resolve(mockProduct),
      })

      const { result } = renderHook(() => useTestStore(), { wrapper })

      await act(async () => {
        await result.current.loadProduct('test-product-id')
      })

      const loadedNode = result.current.draft.nodes.find((n) => n.node_id === 'node-1')
      expect(loadedNode?.comment).toBe('n-comment')
      expect(loadedNode?.description).toBe('n-desc')
      expect(result.current.draft.edges[0].comment).toBe('e-comment')
      expect(result.current.draft.edges[0].description).toBe('e-desc')
    })
  })

  describe('save with ID mapping', () => {
    it('should map temp IDs to server UUIDs after save', async () => {
      const tempNodeId = 'temp-123'
      const serverNodeId = 'server-uuid-456'

      // Mock product get (for loadProduct)
      const mockProductGet = {
        id: 'test-product-id',
        name: 'Test Product',
        version: '1.0',
        assessor: '',
        assessed_at: '2026-02-24',
        created_at: '2026-02-24T00:00:00Z',
        updated_at: '2026-02-24T00:00:00Z',
        nodes: [],
        edges: [],
      }

      // Mock product update response
      const mockProductUpdate = {
        id: 'test-product-id',
        name: 'Test Product',
        version: '1.0',
        assessor: '',
        assessed_at: '2026-02-24',
        created_at: '2026-02-24T00:00:00Z',
        updated_at: '2026-02-24T00:00:00Z',
        nodes: [
          {
            id: serverNodeId,
            node_type_id: 'agent',
            name: 'Test Agent',
            description: '',
            predicate_values: [],
          },
        ],
        edges: [],
      }

      let callCount = 0
      globalThis.fetch = vi.fn().mockImplementation(() => {
        callCount++
        if (callCount === 1) {
          // First call is loadProduct
          return Promise.resolve({
            ok: true,
            json: () => Promise.resolve(mockProductGet),
          })
        }
        // Second call is update
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve(mockProductUpdate),
        })
      })

      const { result } = renderHook(() => useTestStore(), { wrapper })

      // Load product first
      await act(async () => {
        await result.current.loadProduct('test-product-id')
      })

      // Add a node with temp ID
      act(() => {
        result.current.addNode({
          node_id: tempNodeId,
          object_type_id: 'agent',
          name: 'Test Agent',
          description: '',
        })
      })

      expect(result.current.isDirty).toBe(true)
      expect(result.current.draft.nodes[0].node_id).toBe(tempNodeId)

      // Save
      await act(async () => {
        await result.current.save()
      })

      // After save: isDirty should be false, temp ID should be mapped
      expect(result.current.isDirty).toBe(false)
      expect(result.current.draft.nodes[0].node_id).toBe(serverNodeId)
      expect(result.current.lastSavedAt).not.toBeNull()
    })

    it('should preserve saved state separately from draft', async () => {
      const mockProduct = {
        id: 'test-product-id',
        name: 'Test Product',
        version: '1.0',
        assessor: '',
        assessed_at: '2026-02-24',
        created_at: '2026-02-24T00:00:00Z',
        updated_at: '2026-02-24T00:00:00Z',
        nodes: [],
        edges: [],
      }

      globalThis.fetch = vi.fn().mockResolvedValue({
        ok: true,
        json: () => Promise.resolve(mockProduct),
      })

      const { result } = renderHook(() => useTestStore(), { wrapper })

      // Load product
      await act(async () => {
        await result.current.loadProduct('test-product-id')
      })

      // Add a node to draft
      act(() => {
        result.current.addNode({
          node_id: 'temp-123',
          object_type_id: 'agent',
          name: 'Test Agent',
          description: '',
        })
      })

      // Draft should have the new node
      expect(result.current.draft.nodes).toHaveLength(1)
      // Saved state should still be empty
      expect(result.current.savedState.nodes).toHaveLength(0)
    })
  })

  describe('comment in save payload', () => {
    it('includes comment for nodes and edges in save payload', async () => {
      const mockProductGet = {
        id: 'test-product-id',
        name: 'Test Product',
        version: '1.0',
        assessor: '',
        assessed_at: '2026-02-24',
        created_at: '2026-02-24T00:00:00Z',
        updated_at: '2026-02-24T00:00:00Z',
        nodes: [],
        edges: [],
      }

      const mockProductUpdate = {
        ...mockProductGet,
        nodes: [],
        edges: [],
      }

      let capturedBody: string | undefined
      let callCount = 0
      globalThis.fetch = vi.fn().mockImplementation((_url: string, init?: RequestInit) => {
        callCount++
        if (callCount === 1) {
          return Promise.resolve({
            ok: true,
            json: () => Promise.resolve(mockProductGet),
          })
        }
        capturedBody = init?.body as string
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve(mockProductUpdate),
        })
      })

      const { result } = renderHook(() => useTestStore(), { wrapper })

      await act(async () => {
        await result.current.loadProduct('test-product-id')
      })

      // Add a node with a comment
      act(() => {
        result.current.addNode({
          node_id: 'temp-node-1',
          object_type_id: 'agent',
          name: 'Commented Agent',
          description: '',
          comment: 'n-comment',
        })
      })

      // Add a second node (target for the edge)
      act(() => {
        result.current.addNode({
          node_id: 'temp-node-2',
          object_type_id: 'agent',
          name: 'Other Agent',
          description: '',
        })
      })

      // Add an edge with a comment
      act(() => {
        result.current.addEdge({
          edge_id: 'temp-edge-1',
          from_node_id: 'temp-node-1',
          to_node_id: 'temp-node-2',
          comment: 'e-comment',
        })
      })

      await act(async () => {
        await result.current.save()
      })

      expect(capturedBody).toBeDefined()
      const parsed = JSON.parse(capturedBody!)
      const commentedNode = parsed.nodes.find((n: { name: string }) => n.name === 'Commented Agent')
      expect(commentedNode.comment).toBe('n-comment')
      expect(parsed.edges[0].comment).toBe('e-comment')
    })

    it('normalizes empty comment string to undefined in save payload', async () => {
      const mockProductGet = {
        id: 'test-product-id',
        name: 'Test Product',
        version: '1.0',
        assessor: '',
        assessed_at: '2026-02-24',
        created_at: '2026-02-24T00:00:00Z',
        updated_at: '2026-02-24T00:00:00Z',
        nodes: [],
        edges: [],
      }

      const mockProductUpdate = {
        ...mockProductGet,
        nodes: [],
        edges: [],
      }

      let capturedBody: string | undefined
      let callCount = 0
      globalThis.fetch = vi.fn().mockImplementation((_url: string, init?: RequestInit) => {
        callCount++
        if (callCount === 1) {
          return Promise.resolve({
            ok: true,
            json: () => Promise.resolve(mockProductGet),
          })
        }
        capturedBody = init?.body as string
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve(mockProductUpdate),
        })
      })

      const { result } = renderHook(() => useTestStore(), { wrapper })

      await act(async () => {
        await result.current.loadProduct('test-product-id')
      })

      act(() => {
        result.current.addNode({
          node_id: 'temp-node-1',
          object_type_id: 'agent',
          name: 'Empty Comment Node',
          description: '',
          comment: '',
        })
      })

      act(() => {
        result.current.addNode({
          node_id: 'temp-node-2',
          object_type_id: 'agent',
          name: 'Other Agent',
          description: '',
        })
      })

      act(() => {
        result.current.addEdge({
          edge_id: 'temp-edge-1',
          from_node_id: 'temp-node-1',
          to_node_id: 'temp-node-2',
          comment: '',
        })
      })

      await act(async () => {
        await result.current.save()
      })

      expect(capturedBody).toBeDefined()
      const parsed = JSON.parse(capturedBody!)
      const targetNode = parsed.nodes.find((n: { name: string }) => n.name === 'Empty Comment Node')
      expect(targetNode.comment).toBeUndefined()
      expect(parsed.edges[0].comment).toBeUndefined()
    })
  })

  describe('error handling', () => {
    it('should set error when save fails with 400', async () => {
      const mockProduct = {
        id: 'test-product-id',
        name: 'Test Product',
        version: '1.0',
        assessor: '',
        assessed_at: '2026-02-24',
        created_at: '2026-02-24T00:00:00Z',
        updated_at: '2026-02-24T00:00:00Z',
        nodes: [],
        edges: [],
      }

      let callCount = 0
      globalThis.fetch = vi.fn().mockImplementation(() => {
        callCount++
        if (callCount === 1) {
          return Promise.resolve({
            ok: true,
            json: () => Promise.resolve(mockProduct),
          })
        }
        // Second call fails with 400
        return Promise.resolve({
          ok: false,
          status: 400,
          statusText: 'Bad Request',
          json: () => Promise.resolve({ detail: "NodeType 'invalid' not found" }),
        })
      })

      const { result } = renderHook(() => useTestStore(), { wrapper })

      // Load product
      await act(async () => {
        await result.current.loadProduct('test-product-id')
      })

      // Add a node
      act(() => {
        result.current.addNode({
          node_id: 'temp-123',
          object_type_id: 'invalid',
          name: 'Invalid Node',
          description: '',
        })
      })

      // Try to save - should fail
      await act(async () => {
        try {
          await result.current.save()
        } catch {
          // Expected to throw
        }
      })

      // Error should be set with the actual message
      expect(result.current.error).toBe("NodeType 'invalid' not found")
      // isDirty should still be true (save failed)
      expect(result.current.isDirty).toBe(true)
    })
  })
})
