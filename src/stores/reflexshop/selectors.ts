export const selectors = {
  productCard: "article.product-card",
  productLink: "a.name-link.product_link_normal, a.image-link.product_link_normal",
  title: "a.name-link.product_link_normal",
  price: ".sale-price, .actual-price, .price-container",
  image: "img.product-image",
  stock: ".stock-status .stock-item, .stock-item.info-item",
  addToCart: ".cart-button, .add-to-cart-button",
  nextPage: "link[rel='next'], a.next-button:not(.inactive)",
  detailProduct: ".product-page-content, .js-product, body",
  detailStock: ".stock-item.info-item, .stock-status .stock-item",
  detailPrice: ".actual-price, .sale-price, .price-content",
  detailSku: ".sku"
};
