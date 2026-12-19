def subtotal(prices):
    """Add item prices before tax."""
    return sum(prices)


def invoice(prices, tax):
    return subtotal(prices) + tax
