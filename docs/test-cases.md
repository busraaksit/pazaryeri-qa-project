# PAZARYERİ – TEST CASES

## 1. Test Information

- Project: Pazaryeri E-Commerce Application
- Test Type: Functional Testing
- Test Level: System Testing
- Test Approach: Positive Testing, Negative Testing, Boundary Value Analysis
- Prepared By: QA Tester

---

## 2. Product Listing and Filtering

### TC-001 – Verify Product Listing
- Priority: High
- Preconditions: Application is accessible.
- Steps:
  1. Open the home page.
  2. Navigate to the products section.
- Expected Result: Available products should be displayed with correct names, prices and categories.

### TC-002 – Filter Products by Category
- Priority: High
- Steps:
  1. Select a product category.
  2. Review the displayed products.
- Expected Result: Only products belonging to the selected category should be displayed.

### TC-003 – Filter Products by Maximum Price
- Priority: Medium
- Steps:
  1. Change the maximum price filter.
  2. Review the product list.
- Expected Result: Products exceeding the selected maximum price should not be displayed.

### TC-004 – Sort Products by Price Ascending
- Priority: Medium
- Steps:
  1. Select price ascending sorting.
  2. Review product prices.
- Expected Result: Products should be sorted from lowest to highest price.

### TC-005 – Sort Products by Rating
- Priority: Medium
- Steps:
  1. Select rating sorting.
  2. Review product ratings.
- Expected Result: Products should be sorted from highest to lowest rating.

---

## 3. Product Search

### TC-006 – Search Existing Product
- Priority: High
- Steps:
  1. Enter an existing product name.
  2. Review search results.
- Expected Result: Matching products should be displayed.

### TC-007 – Search Non-Existing Product
- Priority: Medium
- Steps:
  1. Enter a product name that does not exist.
  2. Review search results.
- Expected Result: No products should be displayed and the empty-state message should appear.

### TC-008 – Search Using Turkish Characters
- Priority: Medium
- Steps:
  1. Enter a search term containing Turkish characters.
  2. Review search results.
- Expected Result: Search should handle Turkish characters correctly.

---

## 4. Favorites

### TC-009 – Add Product to Favorites
- Priority: Medium
- Steps:
  1. Select a product.
  2. Click the favorite button.
- Expected Result: Product should be added to favorites.

### TC-010 – Remove Product from Favorites
- Priority: Medium
- Preconditions: At least one product is already favorited.
- Steps:
  1. Click the favorite button again.
- Expected Result: Product should be removed from favorites.

---

## 5. Shopping Cart

### TC-011 – Add Product to Cart
- Priority: High
- Steps:
  1. Select an available product.
  2. Click Add to Cart.
  3. Open the shopping cart.
- Expected Result: Selected product should appear in the cart with quantity 1.

### TC-012 – Increase Product Quantity
- Priority: High
- Preconditions: Cart contains at least one product.
- Steps:
  1. Open the cart.
  2. Click the increase quantity button.
- Expected Result: Quantity and cart subtotal should increase correctly.

### TC-013 – Remove Product from Cart
- Priority: High
- Preconditions: Cart contains at least one product.
- Steps:
  1. Open the cart.
  2. Click Remove.
- Expected Result: Selected product should be removed from the cart.

### TC-014 – Prevent Adding More Than Available Stock
- Priority: High
- Preconditions: Product has a limited available stock.
- Steps:
  1. Add the product to the cart.
  2. Attempt to increase its quantity beyond available stock.
- Expected Result: Quantity should not exceed available stock and an appropriate warning should appear.

### TC-015 – Clear Shopping Cart
- Priority: Medium
- Preconditions: Cart contains products.
- Steps:
  1. Open the cart.
  2. Click Clear Cart.
- Expected Result: All products should be removed and cart totals should be reset.

---

## 6. Coupon and Shipping

### TC-016 – Apply Valid Percentage Coupon
- Priority: High
- Steps:
  1. Add products to the cart.
  2. Enter coupon code INDIRIM10.
  3. Apply the coupon.
- Expected Result: A 10% discount should be applied correctly.

### TC-017 – Apply Fixed Discount Coupon
- Priority: High
- Preconditions: Cart subtotal is at least 300 TL.
- Steps:
  1. Add products worth at least 300 TL.
  2. Enter coupon code HOSGELDIN.
  3. Apply the coupon.
- Expected Result: A 50 TL discount should be applied.

### TC-018 – Apply Invalid Coupon
- Priority: Medium
- Steps:
  1. Enter an invalid coupon code.
  2. Apply the coupon.
- Expected Result: An invalid coupon warning should be displayed.

### TC-019 – Verify Free Shipping Boundary
- Priority: High
- Steps:
  1. Prepare a cart with a post-discount subtotal below 500 TL.
  2. Check shipping cost.
  3. Increase the post-discount subtotal to exactly 500 TL.
  4. Check shipping cost again.
- Expected Result:
  - Below 500 TL: Shipping fee should be 49.90 TL.
  - At 500 TL: Shipping should be free.

---

## 7. Checkout Validation

### TC-020 – Submit Checkout with Empty Required Fields
- Priority: High
- Steps:
  1. Add a product to the cart.
  2. Navigate to checkout.
  3. Leave required fields empty.
  4. Submit the order.
- Expected Result: Validation errors should be displayed and the order should not be created.

### TC-021 – Validate Invalid Email Address
- Priority: High
- Steps:
  1. Enter an invalid email address.
  2. Submit the checkout form.
- Expected Result: An email validation error should be displayed.

### TC-022 – Validate Phone Number
- Priority: Medium
- Steps:
  1. Enter an invalid phone number.
  2. Submit the checkout form.
- Expected Result: The phone number should be rejected unless it matches the expected Turkish mobile format.

### TC-023 – Validate Address Minimum Length
- Priority: Medium
- Steps:
  1. Enter an address shorter than 10 characters.
  2. Submit the checkout form.
- Expected Result: Address validation error should be displayed.

### TC-024 – Validate Credit Card Number
- Priority: High
- Steps:
  1. Enter a card number with an invalid length or failed Luhn checksum.
  2. Submit the checkout form.
- Expected Result: Invalid card number should be rejected.

### TC-025 – Validate Expiration Date
- Priority: High
- Steps:
  1. Enter an invalid or expired card expiration date.
  2. Submit the checkout form.
- Expected Result: Invalid expiration date should be rejected.

---

## 8. Order Management

### TC-026 – Complete Successful Order
- Priority: Critical
- Preconditions: Cart contains products and checkout information is valid.
- Steps:
  1. Navigate to checkout.
  2. Enter valid customer information.
  3. Enter valid payment information.
  4. Accept the required agreement.
  5. Submit the order.
- Expected Result: Order should be created successfully and the order confirmation page should be displayed.

### TC-027 – Prevent Checkout with Empty Cart
- Priority: High
- Preconditions: Shopping cart is empty.
- Steps:
  1. Navigate directly to the checkout URL.
- Expected Result: Checkout page should not be accessible without products in the cart.

### TC-028 – Verify Cart Reset After Successful Order
- Priority: High
- Preconditions: An order has been completed successfully.
- Steps:
  1. Complete an order.
  2. Open the shopping cart.
- Expected Result: Cart should be empty after successful order completion.

---

## 9. Test Execution

| Test Case ID | Actual Result | Status |
|---|---|---|
| TC-001 | Pending | NOT RUN |
| TC-002 | Pending | NOT RUN |
| TC-003 | Pending | NOT RUN |
| TC-004 | Pending | NOT RUN |
| TC-005 | Pending | NOT RUN |
| TC-006 | Pending | NOT RUN |
| TC-007 | Pending | NOT RUN |
| TC-008 | Pending | NOT RUN |
| TC-009 | Pending | NOT RUN |
| TC-010 | Pending | NOT RUN |
| TC-011 | Pending | NOT RUN |
| TC-012 | Pending | NOT RUN |
| TC-013 | Pending | NOT RUN |
| TC-014 | Pending | NOT RUN |
| TC-015 | Pending | NOT RUN |
| TC-016 | Pending | NOT RUN |
| TC-017 | Pending | NOT RUN |
| TC-018 | Pending | NOT RUN |
| TC-019 | Pending | NOT RUN |
| TC-020 | Pending | NOT RUN |
| TC-021 | Pending | NOT RUN |
| TC-022 | Pending | NOT RUN |
| TC-023 | Pending | NOT RUN |
| TC-024 | Pending | NOT RUN |
| TC-025 | Pending | NOT RUN |
| TC-026 | Pending | NOT RUN |
| TC-027 | Pending | NOT RUN |
| TC-028 | Pending | NOT RUN |