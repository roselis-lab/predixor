from uuid import uuid4

from app.schemas.product import EdgeBase, EdgeUpdate, NodeBase, NodeUpdate


def test_node_base_accepts_comment():
    n = NodeBase(object_type_id="agent", name="x", comment="hello")
    assert n.comment == "hello"


def test_node_base_comment_optional():
    n = NodeBase(object_type_id="agent", name="x")
    assert n.comment is None


def test_node_update_accepts_comment():
    n = NodeUpdate(object_type_id="agent", name="x", comment="ctx")
    assert n.comment == "ctx"


def test_edge_base_accepts_comment():
    e = EdgeBase(from_node_id=uuid4(), to_node_id=uuid4(), comment="ctx")
    assert e.comment == "ctx"


def test_edge_update_accepts_comment():
    e = EdgeUpdate(from_node_id="a", to_node_id="b", comment="ctx")
    assert e.comment == "ctx"
