import express, { type Express } from "express";
import { createServer, type Server } from "http";
import fetch from 'node-fetch';

const STORE = process.env.SHOPIFY_STORE_DOMAIN; // e.g. your-store.myshopify.com
const TOKEN = process.env.SHOPIFY_STOREFRONT_ACCESS_TOKEN; // optional

async function storefrontQuery(query: string) {
  if (!STORE || !TOKEN) throw new Error('Set SHOPIFY_STORE_DOMAIN and SHOPIFY_STOREFRONT_ACCESS_TOKEN in env');
  const res = await fetch(`https://${STORE}/api/2024-10/graphql.json`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Shopify-Storefront-Access-Token': TOKEN },
    body: JSON.stringify({ query })
  });
  return res.json();
}

// CART proxy endpoints using Shopify AJAX API via storefront (non-auth). These endpoints assume theme/cart usage; we implement a minimal cart stored server-side for dev fallback.
interface CartItem {
  variantId: string;
  quantity: number;
}

interface Cart {
  items: CartItem[];
}

let DEV_CART: Cart = { items: [] };

export async function registerRoutes(app: Express): Promise<Server> {
  // GET /api/collections
  app.get('/api/collections', async (req, res) => {
    try {
      const q = `{
        collections(first:20) { edges { node { id handle title } } }
      }`;
      const data = await storefrontQuery(q);
      res.json(data.data.collections.edges.map((e: any) => e.node));
    } catch (e: any) { res.status(500).json({ error: e.message }); }
  });

  // GET /api/products or /api/product/:handle
  app.get('/api/products', async (req, res) => {
    try {
      const q = `{
        products(first:50) { edges { node { id handle title descriptionHtml images(first:5){edges{node{url}}} variants(first:10){edges{node{id,availableForSale,price}}} } } }`;
      const data = await storefrontQuery(q);
      res.json(data.data.products.edges.map((e: any) => e.node));
    } catch(e: any){ res.status(500).json({ error: e.message }) }
  });
  
  app.get('/api/product/:handle', async (req, res) => {
    try {
      const handle = req.params.handle;
      const q = `{
        productByHandle(handle: "${handle}") {
          id title descriptionHtml vendor images(first:10){edges{node{url}}}
          variants(first:20){edges{node{id,availableForSale,price,sku}}}
        }
      }`;
      const data = await storefrontQuery(q);
      res.json(data.data.productByHandle);
    } catch(e: any){ res.status(500).json({ error: e.message }) }
  });

  app.get('/api/cart', (req, res) => res.json(DEV_CART));
  
  app.post('/api/cart/add', express.json(), (req, res) => {
    const { variantId, quantity=1 } = req.body;
    const existing = DEV_CART.items.find((i: CartItem) => i.variantId === variantId);
    if (existing) existing.quantity += quantity; else DEV_CART.items.push({ variantId, quantity });
    res.json(DEV_CART);
  });
  
  app.post('/api/cart/update', express.json(), (req, res) => {
    const { variantId, quantity } = req.body;
    DEV_CART.items = DEV_CART.items.map((i: CartItem) => i.variantId===variantId? {...i, quantity}: i);
    res.json(DEV_CART);
  });
  
  app.post('/api/cart/remove', express.json(), (req, res) => {
    const { variantId } = req.body;
    DEV_CART.items = DEV_CART.items.filter((i: CartItem) => i.variantId !== variantId);
    res.json(DEV_CART);
  });

  const httpServer = createServer(app);
  return httpServer;
}