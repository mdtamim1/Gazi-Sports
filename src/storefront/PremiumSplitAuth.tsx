import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import {
  User,
  Mail,
  Phone,
  Lock,
  Eye,
  EyeOff,
  ArrowRight,
  AlertCircle,
  CheckCircle2,
  Loader2,
} from 'lucide-react';
import './premium-split-auth.css';

interface SlideItem {
  id: number;
  image: string;
  alt: string;
  label: string;
}

const SHOWCASE_SLIDES: SlideItem[] = [
  {
    id: 0,
    image: '/assets/auth-slide-1.webp',
    alt: 'Cricket bat, match football and badminton sports gear on stadium pitch at sunset',
    label: 'Sports Gear Showcase',
  },
  {
    id: 1,
    image: '/assets/auth-slide-2.webp',
    alt: 'Luxury matte dumbbells and gym equipment in golden sunlight',
    label: 'Gym Equipment Showcase',
  },
  {
    id: 2,
    image: '/assets/auth-slide-3.webp',
    alt: 'Golden championship trophy and sports balls at stadium sunset',
    label: 'Championship Trophy Showcase',
  },
];

export interface PremiumSplitAuthProps {
  isRegister: boolean;
  onToggleMode: (nextIsRegister: boolean) => void;
  authName: string;
  setAuthName: (val: string) => void;
  authPhone: string;
  setAuthPhone: (val: string) => void;
  authEmail: string;
  setAuthEmail: (val: string) => void;
  authPassword: string;
  setAuthPassword: (val: string) => void;
  showPassword: boolean;
  setShowPassword: (val: boolean) => void;
  authError: string;
  authSuccess: string;
  authLoading: boolean;
  onSubmit: (e: React.FormEvent) => void;
}

export const PremiumSplitAuth: React.FC<PremiumSplitAuthProps> = ({
  isRegister,
  onToggleMode,
  authName,
  setAuthName,
  authPhone,
  setAuthPhone,
  authEmail,
  setAuthEmail,
  authPassword,
  setAuthPassword,
  showPassword,
  setShowPassword,
  authError,
  authSuccess,
  authLoading,
  onSubmit,
}) => {
  const [activeSlide, setActiveSlide] = useState(0);

  // Smooth auto-rotating showcase carousel synced with center bridge pills
  useEffect(() => {
    const timer = setInterval(() => {
      setActiveSlide(prev => (prev + 1) % SHOWCASE_SLIDES.length);
    }, 5200);
    return () => clearInterval(timer);
  }, [activeSlide]);

  return (
    <div className="split-auth-viewport">
      {/* Studio Ambient Soft Lights */}
      <div className="split-auth-ambient-orb orb-a" aria-hidden="true" />
      <div className="split-auth-ambient-orb orb-b" aria-hidden="true" />

      {/* Outer Dark Anodized Bezel */}
      <div className="split-auth-frame">
        <div className="split-auth-panels">
          {/* LEFT PANEL: Clean Editorial Sports Visual Showcase */}
          <div className="split-auth-left">
            {SHOWCASE_SLIDES.map((slide, idx) => (
              <div
                key={slide.id}
                className={`split-slide ${idx === activeSlide ? 'active' : ''}`}
                aria-hidden={idx !== activeSlide}
              >
                <img
                  src={slide.image}
                  alt={slide.alt}
                  className="split-slide-img"
                  loading={idx === 0 ? 'eager' : 'lazy'}
                />
              </div>
            ))}

            <div className="split-auth-left-overlay" />
          </div>

          {/* CENTER LIQUID CONCAVE STAR-BRIDGE WITH INTERACTIVE DOTS */}
          <div className="split-auth-bridge-wrap">
            <svg
              className="split-auth-bridge-svg"
              viewBox="0 0 180 220"
              preserveAspectRatio="none"
              aria-hidden="true"
            >
              <path
                fill="#0d0e11"
                d="M 84 0 L 96 0 C 96 62, 114 92, 170 100 C 182 102, 182 118, 170 120 C 114 128, 96 158, 96 220 L 84 220 C 84 158, 66 128, 10 120 C -2 118, -2 102, 10 100 C 66 92, 84 62, 84 0 Z"
              />
            </svg>

            <div className="split-auth-dots" role="tablist" aria-label="Showcase slides">
              {SHOWCASE_SLIDES.map((slide, idx) => (
                <button
                  key={slide.id}
                  type="button"
                  role="tab"
                  aria-selected={idx === activeSlide}
                  aria-label={`View slide ${idx + 1}: ${slide.label}`}
                  onClick={() => setActiveSlide(idx)}
                  className={`split-auth-dot ${idx === activeSlide ? 'active' : ''}`}
                />
              ))}
            </div>
          </div>

          {/* RIGHT PANEL: Warm Sunset-Cream Gradient Auth Form */}
          <div className="split-auth-right">
            {/* Top Mode Switcher Bar */}
            <div className="split-auth-top-bar">
              <span className="split-auth-top-prompt">
                {isRegister ? 'Already have an account?' : "Don't have an account?"}
                <button
                  type="button"
                  onClick={() => onToggleMode(!isRegister)}
                  className="split-auth-top-link"
                >
                  {isRegister ? 'Log In' : 'Sign Up'}
                </button>
              </span>
            </div>

            {/* Center Form Area */}
            <div className="split-auth-form-body">
              <div key={isRegister ? 'signup-head' : 'login-head'} className="split-auth-mode-animate">
                <h1 className="split-auth-title">
                  {isRegister ? 'Join Gazi Sports' : 'Welcome Back'}
                </h1>
                <p className="split-auth-subtitle">
                  {isRegister
                    ? 'Create your account and get started with fast delivery'
                    : 'Sign in to track orders, earn rewards, and shop faster'}
                </p>
              </div>

              {authError && (
                <div className="split-auth-alert error" role="alert">
                  <AlertCircle size={15} />
                  <span>{authError}</span>
                </div>
              )}

              {authSuccess && (
                <div className="split-auth-alert success" role="status">
                  <CheckCircle2 size={15} />
                  <span>{authSuccess}</span>
                </div>
              )}

              <form onSubmit={onSubmit} className="split-auth-form">
                {isRegister && (
                  <div className="split-auth-row-2 split-auth-mode-animate">
                    <div className="split-input-group">
                      <User size={16} className="split-input-icon" />
                      <input
                        type="text"
                        required
                        value={authName}
                        onChange={e => setAuthName(e.target.value)}
                        className="split-input"
                        placeholder="Full Name"
                        autoComplete="name"
                      />
                    </div>
                    <div className="split-input-group">
                      <Phone size={16} className="split-input-icon" />
                      <input
                        type="tel"
                        required
                        value={authPhone}
                        onChange={e => setAuthPhone(e.target.value)}
                        className="split-input"
                        placeholder="Mobile Number"
                        autoComplete="tel"
                      />
                    </div>
                  </div>
                )}

                <div className="split-input-group">
                  <Mail size={16} className="split-input-icon" />
                  <input
                    type="email"
                    required
                    value={authEmail}
                    onChange={e => setAuthEmail(e.target.value)}
                    className="split-input"
                    placeholder="Email Address"
                    autoComplete="email"
                  />
                </div>

                <div className="split-input-group">
                  <Lock size={16} className="split-input-icon" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    value={authPassword}
                    onChange={e => setAuthPassword(e.target.value)}
                    className="split-input has-toggle"
                    placeholder="Password"
                    autoComplete={isRegister ? 'new-password' : 'current-password'}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="split-eye-btn"
                    title={showPassword ? 'Hide password' : 'Show password'}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                  >
                    {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>

                <button type="submit" disabled={authLoading} className="split-submit-btn">
                  {authLoading ? (
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
                      <Loader2 size={17} className="login-spinner" />
                      <span>Processing...</span>
                    </span>
                  ) : (
                    <>
                      <span>{isRegister ? 'Sign Up' : 'Log In'}</span>
                      <span className="split-submit-arrow">
                        <ArrowRight size={16} />
                      </span>
                    </>
                  )}
                  <span className="split-submit-sheen" aria-hidden="true" />
                </button>
              </form>

              {/* Divider */}
              <div className="split-auth-divider">
                <span className="split-auth-divider-line" />
                <span className="split-auth-divider-text">or continue with</span>
                <span className="split-auth-divider-line" />
              </div>

              {/* Stable Mounted Real Google Sign-In Container */}
              <div className="split-google-wrap">
                <div className="split-google-card">
                  <div
                    id="google-signin-btn"
                    style={{
                      display: 'flex',
                      justifyContent: 'center',
                      alignItems: 'center',
                      width: '100%',
                      minHeight: '40px',
                    }}
                  />
                </div>
              </div>
            </div>

            {/* Legal Caption */}
            <div className="split-auth-legal">
              By {isRegister ? 'signing up' : 'continuing'}, you agree to our{' '}
              <Link to="/terms-of-service">Terms of Service</Link> and{' '}
              <Link to="/privacy-policy">Privacy Policy</Link>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
