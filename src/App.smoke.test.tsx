import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import App from './App';

describe('App smoke', () => {
  it('renders Cine Compass heading', () => {
    render(<App />);
    expect(screen.getByRole('heading', { name: /cine compass/i })).toBeInTheDocument();
  });
});
