"""Arithmetic evaluator that never runs Python code (replaces eval)."""

import ast
import math
import operator

MAX_LENGTH = 200
MAX_BITS = 10_000
MAX_FACTORIAL = 1_000

BINARY_OPERATORS = {
    ast.Add: operator.add,
    ast.Sub: operator.sub,
    ast.Mult: operator.mul,
    ast.Div: operator.truediv,
    ast.FloorDiv: operator.floordiv,
    ast.Mod: operator.mod,
    ast.Pow: operator.pow,
}

UNARY_OPERATORS = {ast.UAdd: operator.pos, ast.USub: operator.neg}

MATH_NAMES = (
    "sqrt", "pow", "exp", "log", "log2", "log10",
    "sin", "cos", "tan", "asin", "acos", "atan", "atan2",
    "degrees", "radians", "floor", "ceil", "trunc", "fabs",
    "factorial", "gcd", "lcm", "hypot",
)

FUNCTIONS = {name: getattr(math, name) for name in MATH_NAMES}
FUNCTIONS.update({"abs": abs, "round": round, "min": min, "max": max,
                  "sum": lambda *values: sum(values)})

CONSTANTS = {"pi": math.pi, "e": math.e, "tau": math.tau}


def _name_of(node: ast.AST) -> str | None:
    """Accept both `sqrt` and `math.sqrt`."""
    if isinstance(node, ast.Name):
        return node.id
    if isinstance(node, ast.Attribute) and isinstance(node.value, ast.Name):
        if node.value.id == "math":
            return node.attr
    return None


def _evaluate(node: ast.AST):
    if isinstance(node, ast.Constant) and type(node.value) in (int, float):
        return node.value

    if isinstance(node, ast.UnaryOp) and type(node.op) in UNARY_OPERATORS:
        return UNARY_OPERATORS[type(node.op)](_evaluate(node.operand))

    if isinstance(node, ast.BinOp) and type(node.op) in BINARY_OPERATORS:
        left, right = _evaluate(node.left), _evaluate(node.right)
        # Stop expressions such as 9**9**9 from freezing the server.
        if isinstance(node.op, ast.Pow) and isinstance(left, int) and isinstance(right, int):
            if right > 0 and abs(left).bit_length() * right > MAX_BITS:
                raise ValueError("Result is too large.")
        return BINARY_OPERATORS[type(node.op)](left, right)

    name = _name_of(node)
    if name in CONSTANTS:
        return CONSTANTS[name]

    if isinstance(node, ast.Call) and not node.keywords:
        name = _name_of(node.func)
        if name in FUNCTIONS:
            args = []
            for arg in node.args:
                # sum([1, 2]) and max((1, 2)) are written with a list or tuple.
                if name in ("sum", "min", "max") and isinstance(arg, (ast.List, ast.Tuple)):
                    args.extend(_evaluate(item) for item in arg.elts)
                else:
                    args.append(_evaluate(arg))
            if name == "factorial" and args and args[0] > MAX_FACTORIAL:
                raise ValueError("Result is too large.")
            if name == "pow" and len(args) != 2:
                raise ValueError("pow takes two numbers.")
            return FUNCTIONS[name](*args)

    raise ValueError("Only numbers, arithmetic and math functions are allowed.")


def safe_calculate(expression: str):
    if len(expression) > MAX_LENGTH:
        raise ValueError("Expression is too long.")
    return _evaluate(ast.parse(expression.strip(), mode="eval").body)
