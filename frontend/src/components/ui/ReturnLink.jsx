import { useLocation, useNavigate } from 'react-router-dom'
import BackLink from './BackLink.jsx'

// For pages reachable from anywhere (Terms, Privacy, How PACK earns, Contact): back
// returns to the page the person came from inside PACK. Opened directly, from a link
// or a new tab, there's nothing inside PACK to return to, so it offers Home instead.
// Pages that belong to a section (an item, a trip) keep a plain BackLink to their parent.
export default function ReturnLink({ fallbackTo = '/', fallbackLabel = 'Home', className = '' }) {
  const location = useLocation()
  const navigate = useNavigate()
  // React Router gives the first page of a visit the key "default"
  const cameFromPack = location.key !== 'default'

  if (cameFromPack) {
    return <BackLink onClick={() => navigate(-1)} className={className}>Back</BackLink>
  }
  return <BackLink to={fallbackTo} className={className}>{fallbackLabel}</BackLink>
}
