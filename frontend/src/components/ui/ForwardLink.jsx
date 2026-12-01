import { Link } from 'react-router-dom'
import styles from './ForwardLink.module.css'

// The one forward link used across PACK, the mirror of BackLink: a sentence-case
// label followed by a thin chevron. Pass `to` for a page link, `href` for another
// site or an in-page anchor, or `onClick` for an action; `className` is for the
// page's own spacing only.
export default function ForwardLink({ to, href, onClick, children, className = '', ...rest }) {
  const content = (
    <>
      {children}
      <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true">
        <path d="M5.5 3L9.5 7l-4 4" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </>
  )
  const classes = `${styles.forwardLink} ${className}`
  if (to) return <Link to={to} className={classes} {...rest}>{content}</Link>
  if (href) return <a href={href} className={classes} {...rest}>{content}</a>
  return <button type="button" onClick={onClick} className={classes} {...rest}>{content}</button>
}
