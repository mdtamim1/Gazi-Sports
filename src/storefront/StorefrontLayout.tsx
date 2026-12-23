import { useState, useEffect, useRef, Suspense } from 'react';
import { Outlet, Link, useNavigate, useLocation } from 'react-router-dom';
import { Search, ShoppingCart, Heart, User, X, Minus, Plus, Phone, Mail, Menu, ArrowRight, Shield, Truck, RotateCcw, ChevronDown, MapPin } from 'lucide-react';
import { useStorefrontConfig } from '../store/storefrontConfig';
import './storefront.css';
import { useCustomerAuth } from '../context/CustomerAuthContext';
import { preloadPriorityRoutes, preloadRoute } from '../utils/routePreload';

import { OptimizedImage } from '../components/layout/OptimizedImage';
import { isCategoryMatch } from '../utils/storefrontUtils';

const StorefrontPageLoader = () => (
  <div style={{
    minHeight: '400px',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'column',
    gap: '12px',
    padding: '60px 20px',
    color: 'var(--sf-text-secondary, #64748b)'
  }}>
    <div style={{
      width: '32px',
      height: '32px',
      border: '3px solid rgba(220, 38, 38, 0.15)',
      borderTopColor: 'var(--sf-accent, #dc2626)',
      borderRadius: '50%',
      animation: 'spin 0.8s linear infinite'
    }} />
  </div>
);

interface CartItem {
  product: any;
  quantity: number;
}

const CustomLogo = () => (
  <div className="store-custom-logo">
    <div className="logo-line-1">GAZI</div>
    <div className="logo-line-2">
      <span className="logo-word-sports">SPORTS</span>
    </div>
    <div className="logo-line-3">
      <span className="logo-dash">—</span>
      <span className="logo-sub-text">PLAY HARD SHOP SMART</span>
      <span className="logo-dash">—</span>
    </div>
  </div>
);

export default function StorefrontLayout() {
  const [config] = useStorefrontConfig();
  const mapUrl = config.contactInfo.shopLocationMapUrl || 
    (config.contactInfo.shopAddress ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(config.contactInfo.shopAddress)}` : '');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  const { customer } = useCustomerAuth();

  // Helper function to map custom pages to clean slug-based URLs
  const getPageSlugUrl = (link: any) => {
    const labelLower = (link.label || '').toLowerCase().trim();
    if (labelLower === 'privacy policy') return '/privacy-policy';
    if (labelLower === 'terms of service' || labelLower === 'terms and service') return '/terms-of-service';
    if (labelLower === 'about us' || labelLower === 'about') return '/about-us';
    const slug = labelLower.replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
    return `/page/${slug || link.id}`;
  };

  // Filter enabled nav links and dynamically normalize collection links
  const navLinks = config.navLinks
    .filter(n => n.enabled && !['offers', 'offer', 'deals', 'deal'].includes((n.label || '').toLowerCase()))
    .map(link => {
      if (link.customPageContent) {
        return { ...link, url: getPageSlugUrl(link) };
      }
      let url = link.url;
      if (url.startsWith('/store/')) {
        url = url.replace('/store/', '/');
      } else if (url === '/store' || url === '') {
        url = '/';
      }
      const labelLower = (link.label || '').toLowerCase();
      if (labelLower === 'home') {
        url = '/';
      } else if (labelLower === 'offers' || labelLower === 'offer') {
        url = '/collection/offers';
      } else if (labelLower === 'new arrivals' || labelLower === 'new arrival') {
        url = '/collection/new-arrivals';
      } else if (labelLower === 'popular order' || labelLower === 'popular') {
        url = '/collection/popular-order';
      }
      return { ...link, url };
    });

  // Split links into left and right groups around centered logo (excluding duplicate My Account link)
  const filteredNavLinks = navLinks.filter(l => !l.label.toLowerCase().includes('my account') && !l.label.toLowerCase().includes('account'));
  const allNavLinks = [...filteredNavLinks, { id: 99999, label: 'Events', url: '/events' }];
  const halfLength = Math.ceil(allNavLinks.length / 2);
  const leftNavLinks = allNavLinks.slice(0, halfLength);
  const rightNavLinks = allNavLinks.slice(halfLength);

  const renderNavLink = (link: any) => {
    const isShop = 
      (link.label || '').toLowerCase().includes('shop') || 
      (link.label || '').toLowerCase().includes('shоp') || 
      (link.url || '').toLowerCase().endsWith('fitness-item') ||
      link.id === 3;
    if (isShop) {
      const publishedProducts = config.products.filter(p => p.published);
      const getCategorySubtitle = (catName: string, count: number) => {
        const lower = catName.toLowerCase();
        if (lower.includes('trof') || lower.includes('troph')) return `${count} Trophies & Medals`;
        if (lower.includes('gym') || lower.includes('fitness')) return `${count} Fitness Gear`;
        if (lower.includes('sport')) return `${count} Match Equipment`;
        return `${count} Collection Items`;
      };

      const categoryMenuItems = (categories.length > 0 ? categories : [
        { id: 'fallback-fitness', name: 'Fitness Items', count: publishedProducts.length }
      ]).map(cat => {
        const categorySlug = cat.name.toLowerCase().replace(/[^a-z0-9]/g, '-');
        const liveCount = publishedProducts.filter(p => isCategoryMatch(p.category, cat.name)).length || (cat as any).count || 0;
        return {
          key: String(cat.id),
          label: cat.name,
          subtitle: getCategorySubtitle(cat.name, liveCount),
          to: `/collection/${categorySlug}`,
        };
      });

      const shopMenuItems = [
        {
          key: 'all-products',
          label: 'All Products',
          subtitle: `${publishedProducts.length || 209} Sports & Fitness Items`,
          to: '/collection/all',
        },
        ...categoryMenuItems,
        {
          key: 'trending-now',
          label: 'Trending Now',
          subtitle: 'Most Popular Picks',
          to: '/collection/trending',
        },
        {
          key: 'new-arrivals',
          label: 'New Arrivals',
          subtitle: 'Latest Store Drops',
          to: '/collection/new-arrivals',
        },
      ];

      return (
        <div
          key={link.id}
          className="store-nav-shop-wrapper"
          ref={shopDropdownRef}
          onMouseEnter={() => setShopDropdownOpen(true)}
          onMouseLeave={() => setShopDropdownOpen(false)}
          style={{ position: 'relative', display: 'flex', alignItems: 'center' }}
        >
          <Link 
            to={link.url} 
            className="store-nav-link"
            style={{ paddingRight: '4px' }}
          >
            {link.label}
          </Link>
          <button 
            className="store-nav-dropdown-btn" 
            onClick={(e) => {
              e.preventDefault();
              setShopDropdownOpen(prev => !prev);
            }}
            style={{
              background: 'none',
              border: 'none',
              cursor: 'pointer',
              padding: '4px 6px',
              display: 'flex',
              alignItems: 'center',
              transition: 'transform 0.25s cubic-bezier(0.16, 1, 0.3, 1)',
              transform: shopDropdownOpen ? 'rotate(180deg)' : 'none',
              marginLeft: '-6px'
            }}
            title="View Categories"
            aria-expanded={shopDropdownOpen}
          >
            <ChevronDown size={14} />
          </button>
          {shopDropdownOpen && (
            <div className="store-nav-dropdown-menu store-mega-menu" role="menu">
              <div className="store-mega-menu-grid">
                {shopMenuItems.map(item => (
                  <Link
                    key={item.key}
                    to={item.to}
                    role="menuitem"
                    className="store-mega-item"
                    onClick={() => setShopDropdownOpen(false)}
                  >
                    <span className="store-mega-item-title">{item.label}</span>
                    <span className="store-mega-item-sub">{item.subtitle}</span>
                  </Link>
                ))}
              </div>
            </div>
          )}
        </div>
      );
    }
    return (
      <Link 
        key={link.id} 
        to={link.url} 
        className="store-nav-link"
      >
        {link.label}
      </Link>
    );
  };

  // Branding
  const branding = config.branding;

  // Footer columns (with normalized links)
  const footerColumns = config.footerColumns.map(col => ({
    ...col,
    links: col.links.filter(l => l.enabled).map(link => {
      if (link.customPageContent) {
        return { ...link, url: getPageSlugUrl(link) };
      }
      let url = link.url;
      if (url.startsWith('/store/')) {
        url = url.replace('/store/', '/');
      } else if (url === '/store' || url === '') {
        url = '/';
      }
      const labelLower = (link.label || '').toLowerCase();
      if (labelLower === 'home') {
        url = '/';
      } else if (labelLower === 'shop all' || labelLower === 'shop-all') {
        url = '/collection/all';
      } else if (labelLower === 'new arrivals' || labelLower === 'new arrival') {
        url = '/collection/new-arrivals';
      } else if (labelLower === 'offers' || labelLower === 'offer' || labelLower === 'sale') {
        url = '/collection/offers';
      } else if (labelLower === 'popular order' || labelLower === 'popular') {
        url = '/collection/popular-order';
      }
      return { ...link, url };
    }),
  }));

  const [cartOpen, setCartOpen] = useState(false);
  const [wishlistOpen, setWishlistOpen] = useState(false);
  const [cart, setCart] = useState<CartItem[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchHighlightIndex, setSearchHighlightIndex] = useState(-1);
  const [wishlist, setWishlist] = useState<number[]>([]);

  // Load cart and wishlist from localStorage on mount and when customer changes
  useEffect(() => {
    const cartKey = customer ? `cart_${customer.id}` : 'cart_guest';
    const wishlistKey = customer ? `wishlist_${customer.id}` : 'wishlist_guest';
    
    // Load Cart
    const storedCart = localStorage.getItem(cartKey);
    if (storedCart) {
      try {
        setCart(JSON.parse(storedCart));
      } catch {
        setCart([]);
      }
    } else {
      setCart([]);
    }

    // Load Wishlist
    const storedWishlist = localStorage.getItem(wishlistKey);
    if (storedWishlist) {
      try {
        setWishlist(JSON.parse(storedWishlist));
      } catch {
        setWishlist([]);
      }
    } else {
      setWishlist([]);
    }
  }, [customer]);

  // Save Cart to localStorage when it changes
  useEffect(() => {
    const cartKey = customer ? `cart_${customer.id}` : 'cart_guest';
    localStorage.setItem(cartKey, JSON.stringify(cart));
  }, [cart, customer]);

  // Save Wishlist to localStorage when it changes
  useEffect(() => {
    const wishlistKey = customer ? `wishlist_${customer.id}` : 'wishlist_guest';
    localStorage.setItem(wishlistKey, JSON.stringify(wishlist));
  }, [wishlist, customer]);
  const [shopDropdownOpen, setShopDropdownOpen] = useState(false);
  const [mobileShopDropdownOpen, setMobileShopDropdownOpen] = useState(false);
  const shopDropdownRef = useRef<HTMLDivElement>(null);
  
  let categories = config.categories
    .filter(c => c.published)
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .filter(cat => config.products.length === 0 || config.products.some(p => p.published && isCategoryMatch(p.category, cat.name)));

  if (categories.length === 0) {
    const uniqueCategoryNames = Array.from(new Set(config.products.filter(p => p.published).map(p => p.category)));
    categories = uniqueCategoryNames.map((name, index) => ({
      id: index + 1,
      name,
      icon: 'Grid3X3',
      count: config.products.filter(p => p.published && isCategoryMatch(p.category, name)).length,
      published: true,
      sortOrder: index + 1
    }));
  }

  useEffect(() => {
    const handleOutsideClick = (e: MouseEvent) => {
      if (shopDropdownRef.current && !shopDropdownRef.current.contains(e.target as Node)) {
        setShopDropdownOpen(false);
      }
    };
    if (shopDropdownOpen) {
      document.addEventListener('click', handleOutsideClick);
    }
    return () => {
      document.removeEventListener('click', handleOutsideClick);
    };
  }, [shopDropdownOpen]);

  const navigate = useNavigate();
  const searchInputRef = useRef<HTMLInputElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const lastScrollTopRef = useRef(0);
  const [scrolled, setScrolled] = useState(false);
  const location = useLocation();
  const isHome = location.pathname === '/';

  // Meta Pixel SPA PageView Tracking
  useEffect(() => {
    if (typeof window !== 'undefined' && (window as any).fbq) {
      try {
        (window as any).fbq('track', 'PageView');
      } catch {
        // ignore
      }
    }
  }, [location.pathname, location.search]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const handleScroll = () => {
      const st = container.scrollTop;
      
      // Update scrolled state for transparent header
      if (isHome) {
        setScrolled(st > 50);
      } else {
        setScrolled(true);
      }
      lastScrollTopRef.current = st;
    };

    if (!isHome) {
      setScrolled(true);
    } else {
      setScrolled(container.scrollTop > 50);
    }

    container.addEventListener('scroll', handleScroll, { passive: true });
    return () => container.removeEventListener('scroll', handleScroll);
  }, [isHome]);

  // Scroll restoration on route changes
  useEffect(() => {
    setShopDropdownOpen(false);
    setMobileShopDropdownOpen(false);

    const container = containerRef.current;
    if (container) {
      container.scrollTop = 0;
    }
    window.scrollTo(0, 0);
  }, [location.pathname, location.search]);

  // Preload priority routes on idle and prefetch links on hover / touchstart
  useEffect(() => {
    preloadPriorityRoutes();

    const handleInteraction = (e: MouseEvent | TouchEvent) => {
      const target = (e.target as HTMLElement)?.closest('a');
      if (!target) return;
      const href = target.getAttribute('href');
      if (href && href.startsWith('/')) {
        preloadRoute(href);
      }
    };

    document.addEventListener('mouseover', handleInteraction, { passive: true });
    document.addEventListener('touchstart', handleInteraction, { passive: true });

    return () => {
      document.removeEventListener('mouseover', handleInteraction);
      document.removeEventListener('touchstart', handleInteraction);
    };
  }, []);

  useEffect(() => {
    if (mobileSearchOpen && searchInputRef.current) {
      searchInputRef.current.focus();
    }
  }, [mobileSearchOpen]);

  // Background Auto-Sync for Offline Orders
  useEffect(() => {
    const syncOfflineOrders = async () => {
      const pending = localStorage.getItem('pending_sync_orders');
      if (!pending) return;

      try {
        const orders = JSON.parse(pending);
        if (Array.isArray(orders) && orders.length > 0) {
          console.log(`Found ${orders.length} offline orders pending sync...`);
          const remaining: any[] = [];
          
          // Dynamically import the api helper to prevent static dependency cycle
          const { sendOrderToBackend } = await import('../services/api');

          for (const order of orders) {
            const success = await sendOrderToBackend(order);
            if (!success) {
              remaining.push(order);
            }
          }

          if (remaining.length > 0) {
            localStorage.setItem('pending_sync_orders', JSON.stringify(remaining));
          } else {
            localStorage.removeItem('pending_sync_orders');
            console.log('All offline orders successfully synced to backend!');
          }
        }
      } catch (e) {
        console.error('Failed to sync offline orders:', e);
      }
    };

    // Run sync on mount, and then periodically check every 30 seconds
    const timeout = setTimeout(syncOfflineOrders, 5000);
    const interval = setInterval(syncOfflineOrders, 30000);

    return () => {
      clearTimeout(timeout);
      clearInterval(interval);
    };
  }, []);

  const clearCart = () => setCart([]);

  const addToCart = (product: any) => {
    const size = product.selectedSize || 'Free Size';
    setCart(prev => {
      const existing = prev.find(item => item.product.id === product.id && (item.product.selectedSize || 'Free Size') === size);
      if (existing) {
        return prev.map(item =>
          item.product.id === product.id && (item.product.selectedSize || 'Free Size') === size
            ? { ...item, quantity: item.quantity + 1 }
            : item
        );
      }
      return [...prev, { product, quantity: 1 }];
    });
    setCartOpen(true);

    // Meta Pixel AddToCart event
    if (typeof window !== 'undefined' && (window as any).fbq) {
      try {
        (window as any).fbq('track', 'AddToCart', {
          content_name: product.name,
          content_ids: [product.sku || product.id],
          content_type: 'product',
          value: product.price,
          currency: 'BDT'
        });
      } catch {
        // ignore
      }
    }
  };

  const updateQuantity = (productId: number, sizeOrDelta: string | number, possibleDelta?: number) => {
    let size = 'Free Size';
    let delta = 0;
    if (typeof sizeOrDelta === 'string') {
      size = sizeOrDelta;
      delta = possibleDelta ?? 0;
    } else {
      delta = sizeOrDelta;
    }

    setCart(prev =>
      prev
        .map(item => {
          const itemSize = item.product.selectedSize || 'Free Size';
          const matchesProduct = item.product.id === productId;
          const matchesSize = typeof sizeOrDelta !== 'string' || itemSize === size;
          if (matchesProduct && matchesSize) {
            return { ...item, quantity: Math.max(0, item.quantity + delta) };
          }
          return item;
        })
        .filter(item => item.quantity > 0)
    );
  };

  const removeFromCart = (productId: number, size?: string) => {
    setCart(prev =>
      prev.filter(item =>
        item.product.id !== productId ||
        (size !== undefined && (item.product.selectedSize || 'Free Size') !== size)
      )
    );
  };

  const toggleWishlist = (productId: number) => {
    setWishlist(prev =>
      prev.includes(productId)
        ? prev.filter(id => id !== productId)
        : [...prev, productId]
    );
  };

  const cartTotal = cart.reduce((sum, item) => sum + item.product.price * item.quantity, 0);
  const cartCount = cart.reduce((sum, item) => sum + item.quantity, 0);

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    if (searchQuery.trim()) {
      navigate(`/collection/all?search=${encodeURIComponent(searchQuery.trim())}`);
      setSearchQuery('');
      setMobileSearchOpen(false);
      setSearchHighlightIndex(-1);
    }
  };

  return (
    <div className="storefront">
      <div className={`store-sticky-header-container ${isHome && !scrolled ? 'header-transparent' : ''}`}>
        {/* ---- Header ---- */}
        <header className="store-header">
          {!mobileSearchOpen ? (
            <div className="store-header-inner-grid">
              {/* Left Action: Menu Toggle & Left Nav Links */}
              <div className="store-header-left">
                <button 
                  className="store-header-btn" 
                  onClick={() => setMobileMenuOpen(true)}
                  title="Open Menu"
                >
                  <Menu size={22} style={{ color: 'var(--sf-accent)' }} />
                </button>
                
                {/* Left Desktop Menu Links */}
                <nav className="store-header-nav-left desktop-only">
                  {leftNavLinks.map(renderNavLink)}
                </nav>
              </div>

              {/* Center: Logo */}
              <div className="store-header-center">
                <Link to="/" className="store-logo">
                  <CustomLogo />
                </Link>
              </div>

              {/* Right Action: Right Nav Links & Search, Profile, Wishlist & Cart */}
              <div className="store-header-right">
                {/* Right Desktop Menu Links */}
                <nav className="store-header-nav-right desktop-only" style={{ marginRight: '8px' }}>
                  {rightNavLinks.map(renderNavLink)}
                </nav>

                <button 
                  className="store-header-btn" 
                  onClick={() => setMobileSearchOpen(true)}
                  title="Search"
                >
                  <Search size={20} />
                </button>

                <Link 
                  to="/account" 
                  className="store-header-btn desktop-only" 
                  title="My Account"
                  style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                >
                  <User size={20} />
                </Link>

                <button 
                  className="store-header-btn" 
                  title="Wishlist" 
                  onClick={() => setWishlistOpen(true)}
                  style={{ position: 'relative' }}
                >
                  <Heart size={20} />
                  {wishlist.length > 0 && (
                    <span className="cart-count" style={{ background: '#ef4444' }}>
                      {wishlist.length}
                    </span>
                  )}
                </button>

                <button 
                  className="store-header-btn" 
                  title="Cart" 
                  onClick={() => setCartOpen(true)}
                  style={{ position: 'relative' }}
                >
                  <ShoppingCart size={20} />
                  {cartCount > 0 && <span className="cart-count">{cartCount}</span>}
                </button>
              </div>
            </div>
          ) : (
            /* Full Width Search Bar Row (covers header logo & menu items completely) */
            <div className="store-header-search-bar-row">
              <form className="store-search-full" onSubmit={handleSearch}>
                <Search size={18} className="store-search-full-icon" />
                <input
                  ref={searchInputRef}
                  type="text"
                  placeholder="Search products, brands, categories..."
                  value={searchQuery}
                  onChange={(e) => { setSearchQuery(e.target.value); setSearchHighlightIndex(-1); }}
                  style={{ fontSize: '16px' }}
                  onKeyDown={(e) => {
                    const q = searchQuery.trim();
                    if (!q) return;
                    const suggestions = config.products
                      .filter(p => p.published && (
                        p.name.toLowerCase().includes(q.toLowerCase()) ||
                        p.category.toLowerCase().includes(q.toLowerCase()) ||
                        (p.brand && p.brand.toLowerCase().includes(q.toLowerCase())) ||
                        (p.sku && p.sku.toLowerCase().includes(q.toLowerCase()))
                      )).slice(0, 8);
                    if (e.key === 'ArrowDown') {
                      e.preventDefault();
                      setSearchHighlightIndex(prev => Math.min(prev + 1, suggestions.length - 1));
                    } else if (e.key === 'ArrowUp') {
                      e.preventDefault();
                      setSearchHighlightIndex(prev => Math.max(prev - 1, -1));
                    } else if (e.key === 'Enter' && searchHighlightIndex >= 0 && suggestions[searchHighlightIndex]) {
                      e.preventDefault();
                      const p = suggestions[searchHighlightIndex];
                      navigate(`/product/${p.slug || p.id}`);
                      setSearchQuery('');
                      setMobileSearchOpen(false);
                      setSearchHighlightIndex(-1);
                    } else if (e.key === 'Escape') {
                      setSearchQuery('');
                      setMobileSearchOpen(false);
                      setSearchHighlightIndex(-1);
                    }
                  }}
                />
                <button
                  type="button"
                  className="store-search-close-btn"
                  onClick={() => { setMobileSearchOpen(false); setSearchQuery(''); setSearchHighlightIndex(-1); }}
                  title="Close Search"
                >
                  <X size={20} />
                </button>

                {/* Search Suggestions Dropdown */}
                {searchQuery.trim().length >= 1 && (() => {
                  const q = searchQuery.toLowerCase().trim();
                  const suggestions = config.products
                    .filter(p => p.published && (
                      p.name.toLowerCase().includes(q) ||
                      p.category.toLowerCase().includes(q) ||
                      (p.brand && p.brand.toLowerCase().includes(q)) ||
                      (p.sku && p.sku.toLowerCase().includes(q))
                    ))
                    .slice(0, 8);

                  // Helper: highlight matched text
                  const highlight = (text: string) => {
                    const idx = text.toLowerCase().indexOf(q);
                    if (idx === -1) return <span>{text}</span>;
                    return (
                      <>
                        {text.slice(0, idx)}
                        <span className="store-search-highlight">{text.slice(idx, idx + q.length)}</span>
                        {text.slice(idx + q.length)}
                      </>
                    );
                  };

                  // Helper: image URL
                  const getImageUrl = (img: string) => {
                    if (!img) return '/placeholder-product.jpg';
                    if (img.startsWith('http')) return img;
                    return `https://gazisportsonline.com/uploads/${img.replace(/^\/?(uploads\/)?/, '')}`;
                  };

                  return (
                    <div className="store-search-suggestions">
                      {suggestions.length > 0 ? (
                        <>
                          <div className="store-search-suggestions-title">
                            <span className="store-search-count-badge">{suggestions.length}</span>
                            {suggestions.length === 1 ? ' product found' : ' products found'}
                          </div>
                          {suggestions.map((product, idx) => (
                            <div
                              key={product.id}
                              className={`store-search-suggestion-item${searchHighlightIndex === idx ? ' store-search-suggestion-active' : ''}`}
                              onMouseEnter={() => setSearchHighlightIndex(idx)}
                              onClick={() => {
                                navigate(`/product/${product.slug || product.id}`);
                                setSearchQuery('');
                                setMobileSearchOpen(false);
                                setSearchHighlightIndex(-1);
                              }}
                            >
                              <div className="store-search-suggestion-img-wrap">
                                <img
                                  src={getImageUrl(product.image)}
                                  alt={product.name}
                                  className="store-search-suggestion-img"
                                  onError={(e) => { (e.target as HTMLImageElement).src = 'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" width="44" height="44" viewBox="0 0 44 44"><rect width="44" height="44" fill="%23f1f5f9"/><text x="50%" y="50%" text-anchor="middle" dy=".3em" fill="%2394a3b8" font-size="18">🏃</text></svg>'; }}
                                />
                              </div>
                              <div className="store-search-suggestion-info">
                                <div className="store-search-suggestion-name">{highlight(product.name)}</div>
                                <div className="store-search-suggestion-meta">
                                  <span className="store-search-cat-badge">{product.category}</span>
                                  {product.brand ? <span>• {product.brand}</span> : null}
                                </div>
                              </div>
                              <div className="store-search-suggestion-price">
                                <span className="store-search-taka">৳</span>{product.price.toLocaleString()}
                              </div>
                            </div>
                          ))}
                          <div className="store-search-see-all" onClick={() => {
                            navigate(`/collection/all?search=${encodeURIComponent(searchQuery.trim())}`);
                            setSearchQuery('');
                            setMobileSearchOpen(false);
                            setSearchHighlightIndex(-1);
                          }}>
                            <Search size={13} />
                            See all results for "<strong>{searchQuery}</strong>"
                          </div>
                        </>
                      ) : (
                        <div className="store-search-no-results">
                          <div className="store-search-no-results-icon">🔍</div>
                          <div>No products found for "<strong>{searchQuery}</strong>"</div>
                          <div className="store-search-no-results-hint">Try different keywords</div>
                        </div>
                      )}
                    </div>
                  );
                })()}
              </form>
            </div>
          )}
        </header>
      </div>

      {/* ---- Scrollable Container ---- */}
      <div className="storefront-scroll-container" ref={containerRef}>
        {/* ---- Main Content Area ---- */}
        <main>
          <Suspense fallback={<StorefrontPageLoader />}>
            <Outlet context={{ addToCart, toggleWishlist, wishlist, cart, cartTotal, clearCart, updateQuantity, searchQuery, setSearchQuery }} />
          </Suspense>
        </main>

        {/* ---- Footer ---- */}
        <footer className="store-footer">
          <div className="store-footer-inner">
            {/* Contact & Socials Column */}
            <div>
              <h4>Contact Us</h4>
              <ul className="store-footer-links" style={{ marginBottom: '16px' }}>
                {config.contactInfo.phoneNumber && (
                  <li>
                    <a href={`tel:${config.contactInfo.phoneNumber}`} style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <span>📞</span> {config.contactInfo.phoneNumber}
                    </a>
                  </li>
                )}
                {config.contactInfo.email && (
                  <li>
                    <a href={`mailto:${config.contactInfo.email}`} style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <span>✉️</span> {config.contactInfo.email}
                    </a>
                  </li>
                )}
                {config.contactInfo.shopLocationMapUrl && (
                  <li>
                    <a
                      href={config.contactInfo.shopLocationMapUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      style={{ display: 'flex', alignItems: 'center', gap: '8px' }}
                    >
                      <span>📍</span> Find Us on Google Maps
                    </a>
                  </li>
                )}
              </ul>
              <div className="store-footer-socials">
                {config.contactInfo.phoneNumber && (
                  <a href={`tel:${config.contactInfo.phoneNumber}`} className="social-btn phone" title="Call Us">
                    <Phone size={18} />
                  </a>
                )}
                {config.contactInfo.email && (
                  <a href={`mailto:${config.contactInfo.email}`} className="social-btn email" title="Email Us">
                    <Mail size={18} />
                  </a>
                )}
                {config.contactInfo.facebookUrl && (
                  <a href={config.contactInfo.facebookUrl} className="social-btn facebook" title="Facebook" target="_blank" rel="noopener noreferrer">
                    <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor">
                      <path d="M22 12c0-5.52-4.48-10-10-10S2 6.48 2 12c0 4.84 3.44 8.87 8 9.8V15H8v-3h2V9.5C10 7.57 11.57 6 13.5 6H16v3h-2c-.55 0-1 .45-1 1v2h3v3h-3v6.95c4.56-.93 8-4.96 8-9.75z"/>
                    </svg>
                  </a>
                )}
                {config.contactInfo.whatsappNumber && (
                  <a href={`https://wa.me/${config.contactInfo.whatsappNumber}`} className="social-btn whatsapp" title="WhatsApp" target="_blank" rel="noopener noreferrer">
                    <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor">
                      <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L0 24l6.335-1.662c1.746.953 3.71 1.458 5.704 1.459h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z" />
                    </svg>
                  </a>
                )}
                {config.contactInfo.tiktokUrl && (
                  <a href={config.contactInfo.tiktokUrl} className="social-btn tiktok" title="TikTok" target="_blank" rel="noopener noreferrer">
                    <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor">
                      <path d="M12.525.02c1.31-.02 2.61-.01 3.91-.01.08 1.53.63 3.02 1.59 4.23.86.87 2 1.43 3.2 1.61.01 1.33.01 2.66 0 3.99-.99-.12-1.95-.53-2.74-1.15-.65-.54-1.12-1.25-1.38-2.04v7.91c.01 2.22-.84 4.39-2.38 5.96a7.712 7.712 0 01-7.85 1.89 7.64 7.64 0 01-4.7-5.06A7.818 7.818 0 017.065 7.6a7.716 7.716 0 018.3 3.2c-.01 1.43-.02 2.85-.02 4.28a3.528 3.528 0 00-4.04-1.22 3.6 3.6 0 00-2.28 3.32 3.524 3.524 0 003.54 3.52c1.94-.01 3.56-1.57 3.57-3.52q-.01-5.46-.01-10.92q-.3-.02-.6-.04z"/>
                    </svg>
                  </a>
                )}
                {config.contactInfo.instagramUrl && (
                  <a href={config.contactInfo.instagramUrl} className="social-btn instagram" title="Instagram" target="_blank" rel="noopener noreferrer">
                    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <rect x="2" y="2" width="20" height="20" rx="5" ry="5"></rect>
                      <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z"></path>
                      <line x1="17.5" y1="6.5" x2="17.51" y2="6.5"></line>
                    </svg>
                  </a>
                )}
                {mapUrl && (
                  <a href={mapUrl} className="social-btn map" title="Google Maps" target="_blank" rel="noopener noreferrer">
                    <MapPin size={18} />
                  </a>
                )}
              </div>
            </div>

            {footerColumns.map((col, colIdx) => (
              <div key={colIdx}>
                <h4>{col.title}</h4>
                <ul className="store-footer-links">
                  {col.links.map(link => (
                    <li key={link.id}>
                      <Link 
                        to={link.url}
                        onClick={() => {
                          const container = containerRef.current;
                          if (container) {
                            container.scrollTop = 0;
                          }
                          window.scrollTo(0, 0);
                        }}
                      >
                        {link.label}
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            ))}

            {(config.contactInfo.shopAddress || mapUrl) && (
              <div>
                <h4>Our Location</h4>
                {config.contactInfo.shopAddress && (
                  <p style={{ fontSize: '0.85rem', color: '#94a3b8', lineHeight: 1.5, marginBottom: '12px', whiteSpace: 'pre-wrap' }}>
                    📍 {config.contactInfo.shopAddress}
                  </p>
                )}
                {mapUrl && (
                  <a
                    href={mapUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '6px',
                      background: 'rgba(255, 255, 255, 0.08)',
                      color: '#ffffff',
                      border: '1px solid rgba(255, 255, 255, 0.15)',
                      borderRadius: '6px',
                      padding: '6px 12px',
                      fontSize: '0.78rem',
                      fontWeight: 600,
                      cursor: 'pointer',
                      textDecoration: 'none',
                      transition: 'all 0.2s',
                    }}
                    onMouseEnter={e => {
                      e.currentTarget.style.background = 'rgba(255, 255, 255, 0.15)';
                      e.currentTarget.style.borderColor = 'rgba(255, 255, 255, 0.3)';
                    }}
                    onMouseLeave={e => {
                      e.currentTarget.style.background = 'rgba(255, 255, 255, 0.08)';
                      e.currentTarget.style.borderColor = 'rgba(255, 255, 255, 0.15)';
                    }}
                  >
                    <MapPin size={13} /> View on Map
                  </a>
                )}
              </div>
            )}
          </div>
          <div className="store-footer-bottom">
            <div className="footer-payment-bar">
              <div className="footer-payment-header">
                <span className="footer-payment-label">Pay With</span>
                <div className="footer-payment-verified">
                  <span className="footer-payment-verified-text">Verified by</span>
                  <img
                    src="/assets/payments/sslcommerz-verified.svg"
                    alt="Verified by SSLCOMMERZ"
                    className="footer-ssl-badge"
                    loading="lazy"
                    decoding="async"
                  />
                  <span className="footer-payment-tile footer-payment-tile--security" title="PCI DSS Compliant">
                    <img
                      src="/assets/payments/pci-dss.svg"
                      alt="PCI DSS Compliant"
                      loading="lazy"
                      decoding="async"
                    />
                  </span>
                </div>
              </div>
              <div className="footer-payment-logos" role="list" aria-label="Accepted payment methods">
                <span className="footer-payment-tile footer-payment-tile--cod" role="listitem" title="Cash on Delivery">
                  <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <rect x="2" y="6" width="20" height="12" rx="2" />
                    <circle cx="12" cy="12" r="2.5" />
                    <path d="M6 12h.01M18 12h.01" />
                  </svg>
                  <span>Cash on Delivery</span>
                </span>
                {[
                  { src: '/assets/payments/visa.svg', alt: 'VISA' },
                  { src: '/assets/payments/mastercard.svg', alt: 'Mastercard' },
                  { src: '/assets/payments/amex.svg', alt: 'American Express' },
                  { src: '/assets/payments/unionpay.svg', alt: 'UnionPay' },
                  { src: '/assets/payments/bkash.webp', alt: 'bKash' },
                  { src: '/assets/payments/nagad.webp', alt: 'Nagad' },
                  { src: '/assets/payments/rocket.webp', alt: 'Rocket' },
                  { src: '/assets/payments/upay.webp', alt: 'Upay' },
                  { src: '/assets/payments/cellfin.webp', alt: 'CellFin' },
                  { src: '/assets/payments/pathaopay.svg', alt: 'Pathao Pay' },
                  { src: '/assets/payments/okwallet.webp', alt: 'OK Wallet' },
                  { src: '/assets/payments/mobilemoney.webp', alt: 'tap' },
                  { src: '/assets/payments/pocket.webp', alt: 'Pocket' },
                  { src: '/assets/payments/deshipay.webp', alt: 'ST Pay' },
                  { src: '/assets/payments/ipay.webp', alt: 'iPay' },
                  { src: '/assets/payments/meghnapay.webp', alt: 'MeghnaPay' },
                  { src: '/assets/payments/instapay.webp', alt: 'gpay' },
                  { src: '/assets/payments/cashbaba.webp', alt: 'CashBaba' },
                  { src: '/assets/payments/citytouch.webp', alt: 'Citytouch' },
                  { src: '/assets/payments/ibbl.webp', alt: 'Islami Bank' },
                  { src: '/assets/payments/bankasia.webp', alt: 'Bank Asia' },
                  { src: '/assets/payments/mtbl.webp', alt: 'MTB' },
                  { src: '/assets/payments/abbank.webp', alt: 'AB Bank' },
                  { src: '/assets/payments/pbl.webp', alt: 'Prime Bank' },
                  { src: '/assets/payments/nccbank.webp', alt: 'NCC Bank' },
                  { src: '/assets/payments/alarafahbank.webp', alt: 'Islamic Wallet' },
                  { src: '/assets/payments/midland.webp', alt: 'Midland Bank' },
                  { src: '/assets/payments/sbac.webp', alt: 'SBAC Bank' },
                  { src: '/assets/payments/unet.webp', alt: 'UCB ONE' },
                  { src: '/assets/payments/fsibl.webp', alt: 'FSIB' },
                  { src: '/assets/payments/rupalicash.webp', alt: 'RupaliCash' },
                  { src: '/assets/payments/citizen.webp', alt: 'Citizens Bank' },
                  { src: '/assets/payments/lenden.webp', alt: 'Lenden' },
                ].map((item) => (
                  <span key={item.alt} className="footer-payment-tile" role="listitem" title={item.alt}>
                    <img src={item.src} alt={item.alt} loading="lazy" decoding="async" />
                  </span>
                ))}
              </div>
            </div>
            <div className="footer-bottom-meta">
              <span>{branding.copyrightText}</span>
              <span className="footer-bottom-security">
                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
                  <path d="M7 11V7a5 5 0 0 1 10 0v4" />
                </svg>
                100% Secure Checkout
              </span>
            </div>
          </div>
        </footer>
      </div>

      {/* ---- Cart Sidebar ---- */}
      {cartOpen && (
        <>
          <div className="cart-overlay" onClick={() => setCartOpen(false)} />
          <div className="cart-sidebar">
            <div className="cart-header">
              <h3>Shopping Cart ({cartCount})</h3>
              <button className="store-header-btn" onClick={() => setCartOpen(false)}>
                <X size={20} />
              </button>
            </div>

            <div className="cart-items">
              {cart.length === 0 ? (
                <div style={{ textAlign: 'center', padding: '60px 20px', color: 'var(--sf-text-tertiary)' }}>
                  <ShoppingCart size={48} style={{ marginBottom: '16px', opacity: 0.3 }} />
                  <p style={{ fontWeight: 600, color: 'var(--sf-text-secondary)' }}>Your cart is empty</p>
                  <p style={{ fontSize: '0.85rem', marginTop: '4px' }}>Add items to start shopping</p>
                </div>
              ) : (
                cart.map((item) => {
                  const size = item.product.selectedSize || 'Free Size';
                  return (
                    <div key={`${item.product.id}-${size}`} className="cart-item">
                      <OptimizedImage src={item.product.image} alt={item.product.name} className="cart-item-image" width={100} height={100} />
                      <div className="cart-item-info">
                        <div className="cart-item-name">{item.product.name}</div>
                        {size !== 'Free Size' && (
                          <div style={{ fontSize: '0.8rem', color: 'var(--sf-text-secondary)', marginTop: '2px' }}>
                            Size: <strong>{size}</strong>
                          </div>
                        )}
                        <div className="cart-item-price">৳{(item.product.price * item.quantity).toFixed(2)}</div>
                        <div className="cart-item-qty">
                          <button onClick={() => updateQuantity(item.product.id, size, -1)}><Minus size={14} /></button>
                          <span>{item.quantity}</span>
                          <button onClick={() => updateQuantity(item.product.id, size, 1)}><Plus size={14} /></button>
                          <button
                            onClick={() => removeFromCart(item.product.id, size)}
                            style={{ marginLeft: 'auto', color: 'var(--sf-danger)', border: 'none' }}
                          >
                            <X size={14} />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {cart.length > 0 && (
              <div className="cart-footer">


                <div className="cart-total">
                  <span>Subtotal</span>
                  <span>৳{cartTotal.toFixed(2)}</span>
                </div>
                <Link 
                  to="/checkout" 
                  className="cart-checkout-btn" 
                  onClick={() => setCartOpen(false)} 
                  style={{ textDecoration: 'none', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px' }}
                >
                  Proceed to Checkout <ArrowRight size={18} />
                </Link>
                <div className="cart-trust-badges">
                  <span><Shield size={13} /> Secure</span>
                  <span><Truck size={13} /> Fast Delivery</span>
                  <span><RotateCcw size={13} /> Easy Return</span>
                </div>
              </div>
            )}
          </div>
        </>
      )}

      {/* ---- Wishlist Sidebar ---- */}
      {wishlistOpen && (
        <>
          <div className="wishlist-overlay" onClick={() => setWishlistOpen(false)} />
          <div className="wishlist-sidebar">
            <div className="wishlist-header">
              <h3>My Wishlist ({wishlist.length})</h3>
              <button className="store-header-btn" onClick={() => setWishlistOpen(false)}>
                <X size={20} />
              </button>
            </div>

            <div className="wishlist-items">
              {wishlist.length === 0 ? (
                <div style={{ textAlign: 'center', padding: '60px 20px', color: 'var(--sf-text-tertiary)' }}>
                  <Heart size={48} style={{ marginBottom: '16px', opacity: 0.3 }} />
                  <p style={{ fontWeight: 600, color: 'var(--sf-text-secondary)' }}>Your wishlist is empty</p>
                  <p style={{ fontSize: '0.85rem', marginTop: '4px' }}>Add items you love to your wishlist</p>
                </div>
              ) : (
                config.products
                  .filter(product => wishlist.some(id => String(id) === String(product.id)))
                  .map((product) => (
                    <div key={product.id} className="wishlist-item">
                      <OptimizedImage src={product.image} alt={product.name} className="wishlist-item-image" width={100} height={100} />
                      <div className="wishlist-item-info">
                        <Link 
                          to={`/product/${product.slug || product.id}`} 
                          className="wishlist-item-name"
                          onClick={() => setWishlistOpen(false)}
                        >
                          {product.name}
                        </Link>
                        <div className="wishlist-item-price">৳{product.price.toFixed(2)}</div>
                        <div className="wishlist-item-actions">
                          <button 
                            className="wishlist-add-cart-btn"
                            onClick={() => {
                              addToCart(product);
                              setWishlist(prev => prev.filter(id => String(id) !== String(product.id)));
                            }}
                          >
                            Add to Cart
                          </button>
                          <button 
                            className="wishlist-remove-btn"
                            onClick={() => toggleWishlist(product.id)}
                          >
                            Remove
                          </button>
                        </div>
                      </div>
                    </div>
                  ))
              )}
            </div>
          </div>
        </>
      )}
      {/* ---- Mobile Navigation Menu Drawer ---- */}
      {mobileMenuOpen && (
        <>
          <div className="mobile-menu-overlay" onClick={() => setMobileMenuOpen(false)} />
          <div className="mobile-menu-drawer">
            <div className="mobile-menu-header">
              <div className="store-logo" style={{ padding: '0 8px' }}>
                <CustomLogo />
              </div>
              <button className="store-header-btn" onClick={() => setMobileMenuOpen(false)} title="Close Menu">
                <X size={24} />
              </button>
            </div>
            
            <nav className="mobile-menu-nav">
              {navLinks.map(link => {
                const isShop = 
                  (link.label || '').toLowerCase().includes('shop') || 
                  (link.label || '').toLowerCase().includes('shоp') || 
                  (link.url || '').toLowerCase().endsWith('fitness-item') ||
                  link.id === 3;
                if (isShop) {
                  return (
                    <div key={link.id} className="mobile-menu-shop-wrapper" style={{ width: '100%' }}>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%' }}>
                        <Link 
                          to={link.url} 
                          className="mobile-menu-nav-link"
                          onClick={() => setMobileMenuOpen(false)}
                          style={{ flex: 1 }}
                        >
                          {link.label}
                        </Link>
                        <button 
                          className="mobile-menu-dropdown-btn"
                          onClick={(e) => {
                            e.preventDefault();
                            setMobileShopDropdownOpen(!mobileShopDropdownOpen);
                          }}
                          style={{
                            background: 'none',
                            border: 'none',
                            cursor: 'pointer',
                            padding: '12px 16px',
                            color: 'var(--sf-accent)',
                            display: 'flex',
                            alignItems: 'center',
                            transition: 'transform 0.2s ease',
                            transform: mobileShopDropdownOpen ? 'rotate(180deg)' : 'none'
                          }}
                          title="View Categories"
                        >
                          <ChevronDown size={18} />
                        </button>
                      </div>
                      {mobileShopDropdownOpen && (
                        <div 
                          className="mobile-menu-dropdown-list"
                          style={{
                            paddingLeft: '24px',
                            borderLeft: '2px solid rgba(226, 232, 240, 0.4)',
                            marginTop: '4px',
                            marginBottom: '8px'
                          }}
                        >
                          <Link
                              to="/collection/all"
                              className="mobile-menu-dropdown-item"
                              style={{ fontWeight: 600 }}
                              onClick={() => {
                                setMobileShopDropdownOpen(false);
                                setMobileMenuOpen(false);
                              }}
                            >
                              All Products
                            </Link>
                            {categories.length > 0 ? categories.map(cat => {
                              const categorySlug = cat.name.toLowerCase().replace(/[^a-z0-9]/g, '-');
                              return (
                                <Link
                                  key={cat.id}
                                  to={`/collection/${categorySlug}`}
                                  className="mobile-menu-dropdown-item"
                                  onClick={() => {
                                    setMobileShopDropdownOpen(false);
                                    setMobileMenuOpen(false);
                                  }}
                                >
                                  {cat.name}
                                </Link>
                              );
                            }) : (
                              <Link
                                to="/collection/fitness-item"
                                className="mobile-menu-dropdown-item"
                                onClick={() => {
                                  setMobileShopDropdownOpen(false);
                                  setMobileMenuOpen(false);
                                }}
                              >
                                Fitness Items
                              </Link>
                            )}
                        </div>
                      )}
                    </div>
                  );
                }
                return (
                  <Link 
                    key={link.id} 
                    to={link.url} 
                    className="mobile-menu-nav-link"
                    onClick={() => setMobileMenuOpen(false)}
                  >
                    {link.label}
                  </Link>
                );
              })}
              <Link 
                to="/events" 
                className="mobile-menu-nav-link"
                onClick={() => setMobileMenuOpen(false)}
              >
                Events
              </Link>

              <div style={{ borderTop: '1px solid rgba(226, 232, 240, 0.6)', marginTop: '16px', paddingTop: '16px' }}>
                <Link 
                  to="/account" 
                  className="mobile-menu-nav-link"
                  onClick={() => setMobileMenuOpen(false)}
                  style={{ display: 'flex', alignItems: 'center', gap: '10px' }}
                >
                  <User size={18} />
                  <span>{customer ? 'My Profile' : 'Login / Register'}</span>
                </Link>
              </div>
            </nav>

            <div className="mobile-menu-footer">
              <div className="mobile-menu-contact-title">Contact Us</div>
              {config.contactInfo.phoneNumber && (
                <a href={`tel:${config.contactInfo.phoneNumber}`} className="mobile-menu-contact-item">
                  📞 {config.contactInfo.phoneNumber}
                </a>
              )}
              {config.contactInfo.email && (
                <a href={`mailto:${config.contactInfo.email}`} className="mobile-menu-contact-item">
                  ✉️ {config.contactInfo.email}
                </a>
              )}
            </div>
          </div>
        </>
      )}

      {/* Bottom Nav Removed */}

      {/* ---- WhatsApp Floating Chat Button ---- */}
      {config.contactInfo.whatsappNumber && (
        <a 
          href={`https://wa.me/${config.contactInfo.whatsappNumber}`}
          className="whatsapp-floating-btn"
          target="_blank"
          rel="noopener noreferrer"
          title="Chat with us on WhatsApp"
          aria-label="Chat with us on WhatsApp"
        >
          {/* Official WhatsApp app icon */}
          <svg viewBox="0 0 48 48" fill="none" xmlns="http://www.w3.org/2000/svg">
            <path fillRule="evenodd" clipRule="evenodd" d="M24 4C12.954 4 4 12.954 4 24c0 3.69.997 7.147 2.739 10.11L4 44l10.21-2.676A19.92 19.92 0 0 0 24 44c11.046 0 20-8.954 20-20S35.046 4 24 4z" fill="#25D366"/>
            <path fillRule="evenodd" clipRule="evenodd" d="M19.04 15.54c-.39-.88-.8-.9-1.17-.91-.3-.01-.65-.01-1-.01-.35 0-.91.13-1.39.65-.48.52-1.83 1.79-1.83 4.36 0 2.57 1.87 5.05 2.13 5.4.26.35 3.63 5.78 8.93 7.88 4.42 1.74 5.32 1.4 6.28 1.31.95-.09 3.08-1.26 3.52-2.47.43-1.22.43-2.26.3-2.48-.13-.22-.48-.35-1-.61-.52-.26-3.08-1.52-3.56-1.7-.48-.17-.83-.26-1.17.27-.35.52-1.35 1.7-1.65 2.04-.3.35-.61.39-1.13.13-.52-.26-2.2-.81-4.19-2.58-1.55-1.38-2.6-3.08-2.9-3.6-.3-.52-.03-.8.23-1.06.23-.23.52-.61.78-.91.26-.3.35-.52.52-.87.17-.35.09-.65-.04-.91-.13-.26-1.14-2.84-1.59-3.88z" fill="#fff"/>
          </svg>
        </a>
      )}

    </div>
  );
}
