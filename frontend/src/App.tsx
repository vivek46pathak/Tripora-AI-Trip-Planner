
import { useEffect, useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import { MapContainer, TileLayer, Marker, Popup, Polyline, useMap } from 'react-leaflet'
import { divIcon, latLngBounds } from 'leaflet'
import 'leaflet/dist/leaflet.css'

import {
  ArrowRight,
  ArrowUpRight,
  CalendarDays,
  Check,
  ChevronDown,
  Clock3,
  Compass,
  Download,
  Heart,
  MapPin,
  Menu,
  Plane,
  Plus,
  Sparkles,
  Sun,
  Users,
  Wallet,
  X,
  Bookmark,
  Trash2,
  Map,
  Hotel,
  Palmtree,
  Car,
  LoaderCircle,
  UserRound,
  LogOut
} from 'lucide-react'

import {
  onAuthStateChanged,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  sendPasswordResetEmail,
  updateProfile,
  type User
} from 'firebase/auth'

import {
  collection,
  addDoc,
  getDocs,
  query,
  where,
  deleteDoc,
  doc,
  orderBy
} from 'firebase/firestore'

import { auth, db } from './firebase'

// ==========================================
// TYPES
// ==========================================

type Place = {
  name: string
  description: string
  bestTime?: string
  duration?: string
  estimatedCost?: string
  category?: string
}

type DayPlan = {
  day: number
  title: string
  activities: Place[]
}

type HotelOption = {
  name: string
  area: string
  estimatedPrice: string
  description: string
  rating?: string
}

type Trip = {
  id: string
  userId?: string
  destination: string
  days: number
  travelers: number
  budget: number
  travelStyle: string
  startDate: string
  transport: string
  interests: string[]
  summary: string
  totalEstimatedCost: string
  budgetBreakdown: {
    category: string
    amount: string
  }[]
  itinerary: DayPlan[]
  stays: HotelOption[]
  localTips: string[]
  generationSource?: 'gemini' | 'fallback' | string
  createdAt?: string
}

type TransportOption = {
  mode: string
  title: string
  operator?: string | null
  subtitle?: string | null
  depart?: string
  arrive?: string
  flexibleTime?: boolean
  durationMin: number
  stops?: number
  price: number
  pricePer: 'person' | 'vehicle'
  fare: 'listed' | 'estimated'
  priceNote?: string | null
  classes?: { name: string; price: number }[]
  source?: { name?: string | null; url?: string | null }
  readAt?: string | null
  bookingLinks?: { label: string; url: string }[]
}

type TransportModeGroup = {
  mode: string
  count: number
  shown: number
  priceFrom?: number | null
  cheapest?: TransportOption | null
  fastest?: TransportOption | null
  sources?: { name?: string | null; url?: string | null }[]
  options: TransportOption[]
}

type TransportSearchResult = {
  from: { id: string; name: string }
  to: { id: string; name: string }
  date: string
  passengers: number
  roadKm?: number | null
  airKm?: number | null
  data: 'snapshot' | 'live' | string
  readAt: string
  cheapest?: TransportOption | null
  fastest?: TransportOption | null
  modes: TransportModeGroup[]
  notes: string[]
  links?: { plan?: string; page?: string }
  attribution?: string
}

// ==========================================
// API CONFIGURATION
// ==========================================

const API_URL =
  import.meta.env.VITE_API_URL || 'http://localhost:3001'

// Get local date instead of UTC date
function getLocalDate() {
  const date = new Date()

  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')

  return `${year}-${month}-${day}`
}

function getMaxTransportDate() {
  const date = new Date()
  date.setDate(date.getDate() + 180)

  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')

  return `${year}-${month}-${day}`
}

function formatTransportDateTime(value?: string, flexible = false) {
  if (flexible) return 'Flexible timing'
  if (!value) return 'Time not supplied'

  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value

  return new Intl.DateTimeFormat('en-IN', {
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit'
  }).format(date)
}

function formatTransportDuration(minutes: number) {
  const safeMinutes = Math.max(0, Number(minutes) || 0)
  const hours = Math.floor(safeMinutes / 60)
  const remainingMinutes = safeMinutes % 60

  if (!hours) return `${remainingMinutes} min`
  if (!remainingMinutes) return `${hours} hr`
  return `${hours} hr ${remainingMinutes} min`
}

function formatTransportPrice(value: number) {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0
  }).format(value)
}

function getDestinationImageClass(destination: string) {
  const value = destination.toLowerCase().trim()
  const imageRules: Array<[RegExp, string]> = [
    [/\b(goa|panaji|calangute|baga|candolim)\b/, 'saved-art-goa'],
    [/\b(jaipur|amer|amber|pink city)\b/, 'saved-art-jaipur'],
    [/\b(manali|solang|kasol|shimla|spiti|leh|ladakh)\b/, 'saved-art-mountains'],
    [/\b(delhi|new delhi|india gate)\b/, 'saved-art-delhi'],
    [/\b(mumbai|bombay)\b/, 'saved-art-mumbai'],
    [/\b(udaipur|lake city)\b/, 'saved-art-udaipur'],
    [/\b(kerala|kochi|munnar|alleppey|wayanad)\b/, 'saved-art-kerala'],
    [/\b(agra|taj mahal)\b/, 'saved-art-agra'],
    [/\b(varanasi|banaras)\b/, 'saved-art-varanasi'],
  ]
  return imageRules.find(([pattern]) => pattern.test(value))?.[1] || 'saved-art-default'
}

function safeTransportUrl(value?: string | null) {
  if (!value) return null

  try {
    const url = new URL(value)
    return url.protocol === 'https:' || url.protocol === 'http:'
      ? url.toString()
      : null
  } catch {
    return null
  }
}


function buildDayRouteUrl(day: DayPlan, destination: string) {
  const stops = (day.activities || [])
    .map(place => `${place.name}, ${destination}`)
    .filter(value => value.trim().length > 0)

  if (stops.length === 0) return null

  if (stops.length === 1) {
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(stops[0])}`
  }

  // Google Maps Directions supports an ordered origin, destination and waypoints.
  const params = new URLSearchParams({
    api: '1',
    origin: stops[0],
    destination: stops.length > 1 ? stops[stops.length - 1] : stops[0]
  })

  if (stops.length > 2) {
    params.set('waypoints', stops.slice(1, -1).join('|'))
  }

  return `https://www.google.com/maps/dir/?${params.toString()}`
}

// ==========================================
// INTERACTIVE ITINERARY MAP
// ==========================================

type MapStop = {
  name: string
  lat: number
  lon: number
}

type PhotonFeature = {
  geometry?: { coordinates?: number[] }
  properties?: Record<string, unknown>
}

// Share one Nominatim request queue across every day map. This prevents
// multiple itinerary maps from sending overlapping requests on first render.
let nominatimRequestQueue: Promise<void> = Promise.resolve()
let lastNominatimRequestAt = 0

function searchNominatimPlaces(
  query: string,
  bias?: { lat: number; lon: number }
): Promise<PhotonFeature[]> {
  const request = nominatimRequestQueue.then(async () => {
    const elapsed = Date.now() - lastNominatimRequestAt
    const wait = Math.max(0, 1100 - elapsed)
    if (wait) {
      await new Promise(resolve => window.setTimeout(resolve, wait))
    }

    const params = new URLSearchParams({
      q: query,
      format: 'jsonv2',
      limit: '10',
      addressdetails: '1',
      countrycodes: 'in',
      'accept-language': 'en'
    })

    if (bias) {
      // A soft viewbox ranks nearby places higher without excluding them.
      params.set(
        'viewbox',
        `${bias.lon - 1.2},${bias.lat + 1.2},${bias.lon + 1.2},${bias.lat - 1.2}`
      )
    }

    lastNominatimRequestAt = Date.now()
    const response = await fetch(
      `https://nominatim.openstreetmap.org/search?${params.toString()}`,
      { headers: { Accept: 'application/json' } }
    )

    if (response.status === 429) {
      throw new Error('The map place-search service is busy. Please wait a minute and try again.')
    }
    if (!response.ok) {
      throw new Error(`Place search failed (${response.status}). Please try again.`)
    }

    const data = await response.json()
    return (Array.isArray(data) ? data : []).map((item: any) => ({
      geometry: { coordinates: [Number(item.lon), Number(item.lat)] },
      properties: {
        name: item.name,
        display_name: item.display_name,
        type: item.type,
        class: item.class
      }
    })) as PhotonFeature[]
  })

  // Keep the queue usable after a failed request while returning the original
  // rejection to the map that made the request.
  nominatimRequestQueue = request.then(() => undefined, () => undefined)
  return request
}

// Photon is the primary geocoder because it handles partial and landmark
// names more reliably in mobile browsers. Nominatim remains a fallback.
async function searchMapPlaces(
  query: string,
  bias?: { lat: number; lon: number }
): Promise<PhotonFeature[]> {
  const params = new URLSearchParams({ q: query, limit: '10', lang: 'en' })
  if (bias) {
    params.set('lat', String(bias.lat))
    params.set('lon', String(bias.lon))
  }

  try {
    const response = await fetch(`https://photon.komoot.io/api/?${params.toString()}`, {
      headers: { Accept: 'application/json' }
    })
    if (response.ok) {
      const data = await response.json()
      const features = Array.isArray(data?.features) ? data.features : []
      if (features.length > 0) {
        return features.map((feature: PhotonFeature) => {
          const properties = feature.properties || {}
          const displayName = [
            properties.name,
            properties.city,
            properties.state,
            properties.country
          ].filter(Boolean).join(', ')
          return {
            ...feature,
            properties: { ...properties, display_name: displayName }
          }
        })
      }
    }
  } catch {
    // Fall through to the rate-limited Nominatim fallback below.
  }

  return searchNominatimPlaces(query, bias)
}

function distanceBetweenKm(
  first: { lat: number; lon: number },
  second: { lat: number; lon: number }
) {
  const toRadians = (value: number) => (value * Math.PI) / 180
  const earthRadiusKm = 6371
  const latitudeDifference = toRadians(second.lat - first.lat)
  const longitudeDifference = toRadians(second.lon - first.lon)
  const value =
    Math.sin(latitudeDifference / 2) ** 2 +
    Math.cos(toRadians(first.lat)) *
      Math.cos(toRadians(second.lat)) *
      Math.sin(longitudeDifference / 2) ** 2

  return earthRadiusKm * 2 * Math.atan2(Math.sqrt(value), Math.sqrt(1 - value))
}

function getFeatureCoordinates(feature: PhotonFeature | undefined) {
  const coordinates = feature?.geometry?.coordinates
  if (
    !Array.isArray(coordinates) ||
    !Number.isFinite(coordinates[0]) ||
    !Number.isFinite(coordinates[1])
  ) {
    return null
  }

  const lon = Number(coordinates[0])
  const lat = Number(coordinates[1])
  if (lon < -180 || lon > 180 || lat < -90 || lat > 90) return null

  return { lat, lon }
}

function MapBounds({ stops }: { stops: MapStop[] }) {
  const map = useMap()

  useEffect(() => {
    if (stops.length === 0) return

    const frame = window.requestAnimationFrame(() => {
      map.invalidateSize()
      if (stops.length === 1) {
        map.setView([stops[0].lat, stops[0].lon], 13)
        return
      }

      const bounds = latLngBounds(
        stops.map((stop) => [stop.lat, stop.lon] as [number, number])
      )
      map.fitBounds(bounds, { padding: [34, 34], maxZoom: 14 })
    })

    return () => window.cancelAnimationFrame(frame)
  }, [map, stops])

  return null
}

function DayInteractiveMap({
  day,
  destination
}: {
  day: DayPlan
  destination: string
}) {
  const [stops, setStops] = useState<MapStop[]>([])
  const [routeLine, setRouteLine] = useState<[number, number][]>([])
  const [mapLoading, setMapLoading] = useState(true)
  const [mapError, setMapError] = useState('')
  const [routeNote, setRouteNote] = useState('')
  const [mapRetry, setMapRetry] = useState(0)

  useEffect(() => {
    let cancelled = false

    function cleanPlaceName(value: string) {
      return value
        .replace(/\([^)]*\)/g, ' ')
        .replace(/^(visit|explore|discover|enjoy|see|go to|stop at|spend time at)\s+/i, '')
        .replace(/\s+/g, ' ')
        .trim()
    }

    function getNearbyCandidates(
      features: PhotonFeature[],
      center: { lat: number; lon: number }
    ) {
      return features
        .map(feature => {
          const point = getFeatureCoordinates(feature)
          if (!point) return null
          const displayName = String(feature.properties?.display_name || '')
          return {
            ...point,
            displayName,
            distance: distanceBetweenKm(center, point)
          }
        })
        .filter(
          (point): point is {
            lat: number
            lon: number
            displayName: string
            distance: number
          } => point !== null && point.distance <= 100
        )
        .sort((a, b) => {
          // Prefer a result whose full address actually mentions the requested
          // destination, then choose the nearest plausible result.
          const aMatchesDestination = a.displayName.toLowerCase().includes(destination.toLowerCase()) ? 0 : 1
          const bMatchesDestination = b.displayName.toLowerCase().includes(destination.toLowerCase()) ? 0 : 1
          return aMatchesDestination - bMatchesDestination || a.distance - b.distance
        })
    }

    async function loadMapStops() {
      setMapLoading(true)
      setMapError('')
      setRouteNote('')
      setStops([])
      setRouteLine([])

      try {
        const destinationQuery = destination.trim()
        const destinationFeatures = await searchMapPlaces(`${destinationQuery}, India`)
        const destinationCandidates = destinationFeatures
          .map(feature => getFeatureCoordinates(feature))
          .filter((point): point is { lat: number; lon: number } => point !== null)

        if (destinationCandidates.length === 0) {
          throw new Error(`We could not identify "${destinationQuery}" as a map location.`)
        }

        // Prefer a result explicitly named for the destination, not an
        // unrelated nearby administrative result returned first.
        const destinationMatch = destinationFeatures.find(feature => {
          const name = String(feature.properties?.name || '').toLowerCase()
          const display = String(feature.properties?.display_name || '').toLowerCase()
          const target = destinationQuery.toLowerCase()
          return name === target || display.startsWith(`${target},`) || display.includes(`${target},`)
        })
        const destinationCenter =
          getFeatureCoordinates(destinationMatch) || destinationCandidates[0]

        const resolved: MapStop[] = []
        const activities = day.activities || []

        for (const activity of activities) {
          if (cancelled) return

          const originalName = String(activity.name || '').trim()
          const cleanedName = cleanPlaceName(originalName)
          const nearbyCandidates: ReturnType<typeof getNearbyCandidates> = []

          // First search the full itinerary name in the destination. If that
          // fails, retry once with a cleaned name to avoid excessive requests.
          if (originalName) {
            const features = await searchMapPlaces(
              `${originalName}, ${destinationQuery}, India`,
              destinationCenter
            )
            nearbyCandidates.push(...getNearbyCandidates(features, destinationCenter))
          }

          if (nearbyCandidates.length === 0 && cleanedName && cleanedName !== originalName) {
            const features = await searchMapPlaces(`${cleanedName}, ${destinationQuery}`, destinationCenter)
            nearbyCandidates.push(...getNearbyCandidates(features, destinationCenter))
          }

          // Some AI itinerary labels combine multiple landmarks or add an
          // activity description. Try the plain landmark name as a final lookup.
          if (nearbyCandidates.length === 0 && originalName) {
            const features = await searchMapPlaces(originalName, destinationCenter)
            nearbyCandidates.push(...getNearbyCandidates(features, destinationCenter))
          }

          const bestMatch = nearbyCandidates.sort((a, b) => a.distance - b.distance)[0]
          if (bestMatch) {
            resolved.push({
              name: originalName || cleanedName,
              lat: bestMatch.lat,
              lon: bestMatch.lon
            })
          }
        }

        if (cancelled) return

        if (resolved.length === 0) {
          setMapError(
            `We could not match the itinerary place names near ${destinationQuery}. Try generating the trip again, or use more specific landmark names.`
          )
          return
        }

        setStops(resolved)

        if (resolved.length < activities.length) {
          setRouteNote(
            `Showing ${resolved.length} of ${activities.length} itinerary stops. Some AI-generated names could not be matched to verified map locations.`
          )
        }

        if (resolved.length > 1) {
          const longestLeg = Math.max(
            ...resolved.slice(1).map((stop, index) =>
              distanceBetweenKm(resolved[index], stop)
            )
          )

          // Do not draw a misleading route between geographically distant matches.
          if (longestLeg > 150) {
            setRouteNote(
              'The matched stops are too far apart for a reliable day route. Numbered locations are shown without connecting them.'
            )
            return
          }

          try {
            const coordinates = resolved
              .map(stop => `${stop.lon},${stop.lat}`)
              .join(';')
            const routeResponse = await fetch(
              `https://router.project-osrm.org/route/v1/driving/${coordinates}?overview=full&geometries=geojson`
            )

            if (routeResponse.ok) {
              const routeData = await routeResponse.json()
              const routeCoordinates = routeData?.routes?.[0]?.geometry?.coordinates

              if (Array.isArray(routeCoordinates) && routeCoordinates.length > 0) {
                setRouteLine(
                  routeCoordinates.map(
                    (coordinate: number[]) =>
                      [coordinate[1], coordinate[0]] as [number, number]
                  )
                )
              } else {
                setRouteNote('Road directions are unavailable. The verified stops are shown without a route line.')
              }
            } else {
              setRouteNote('Road directions are unavailable. The verified stops are shown without a route line.')
            }
          } catch {
            if (!cancelled) {
              setRouteNote('Road directions are unavailable. The verified stops are shown without a route line.')
            }
          }
        }
      } catch (error) {
        if (!cancelled) {
          setMapError(
            error instanceof Error
              ? error.message
              : 'The map could not load right now. Please check your internet connection and try again.'
          )
        }
      } finally {
        if (!cancelled) setMapLoading(false)
      }
    }

    if (day.activities?.length > 0 && destination.trim()) {
      loadMapStops()
    } else {
      setMapLoading(false)
      setMapError('There are no itinerary stops or destination details to display.')
    }

    return () => {
      cancelled = true
    }
  }, [day, destination, mapRetry])

  const markerIcons = useMemo(
    () =>
      stops.map((_, index) =>
        divIcon({
          className: 'tripora-map-marker-wrapper',
          html: `<div class="tripora-map-marker">${index + 1}</div>`,
          iconSize: [32, 32],
          iconAnchor: [16, 16]
        })
      ),
    [stops]
  )

  return (
    <section className="tripora-map-section">
      <div className="tripora-map-heading">
        <div>
          <strong>Day {day.day} route map</strong>
          <p>Numbered pins show the itinerary stops found near {destination}.</p>
        </div>
        <MapPin size={18} />
      </div>

      {mapLoading ? (
        <div className="tripora-map-message">
          <span className="tripora-map-spinner" />
          <span>Finding and checking stops near {destination}...</span>
        </div>
      ) : mapError || stops.length === 0 ? (
        <div className="tripora-map-message tripora-map-error" role="alert">
          <span>{mapError || 'No itinerary locations could be placed on the map.'}</span>
          <button
            type="button"
            className="tripora-map-retry"
            onClick={() => setMapRetry(value => value + 1)}
          >
            Try again
          </button>
        </div>
      ) : (
        <>
          <div className="tripora-map-canvas">
            <MapContainer
              center={[stops[0].lat, stops[0].lon]}
              zoom={12}
              scrollWheelZoom={false}
              style={{ height: '100%', width: '100%' }}
            >
              <TileLayer
                attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
                url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
              />
              <MapBounds stops={stops} />
              {routeLine.length > 1 && (
                <Polyline
                  positions={routeLine}
                  pathOptions={{ color: '#2563eb', weight: 4, opacity: 0.8 }}
                />
              )}
              {stops.map((stop, index) => (
                <Marker
                  key={`${stop.name}-${index}`}
                  position={[stop.lat, stop.lon]}
                  icon={markerIcons[index]}
                >
                  <Popup>
                    <strong>{index + 1}. {stop.name}</strong>
                  </Popup>
                </Marker>
              ))}
            </MapContainer>
          </div>
          {routeNote && <p className="tripora-map-note">{routeNote}</p>}
          <ol className="tripora-map-legend" aria-label={`Day ${day.day} itinerary stops`}>
            {stops.map((stop, index) => (
              <li key={`${stop.name}-legend-${index}`}>
                <span className="tripora-map-legend-number">{index + 1}</span>
                <span className="tripora-map-legend-name">{stop.name}</span>
              </li>
            ))}
          </ol>
        </>
      )}
    </section>
  )
}

// ==========================================
// MAIN APP
// ==========================================

function App() {

  // ========================================
  // TRIP PLANNER STATES
  // ========================================

  const [destination, setDestination] = useState('')
  const [days, setDays] = useState(3)
  const [travelers, setTravelers] = useState(2)
  const [budget, setBudget] = useState('25000')
  const [style, setStyle] = useState('Balanced')
  const [interests, setInterests] = useState<string[]>([
    'Culture',
    'Food'
  ])
  const [startDate, setStartDate] = useState('')
  const [transport, setTransport] = useState('Flexible')

  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [trip, setTrip] = useState<Trip | null>(null)
  const [savedTrips, setSavedTrips] = useState<Trip[]>([])

  const [activeTab, setActiveTab] = useState<'planner' | 'saved'>(
    'planner'
  )

  const [mobileMenu, setMobileMenu] = useState(false)
  const [notice, setNotice] = useState('')
  const [savingTrip, setSavingTrip] = useState(false)
  const [deletingTripId, setDeletingTripId] = useState<string | null>(
    null
  )

  // ========================================
  // TRANSPORT FINDER STATES
  // ========================================

  // The starting city is entered by the user.
  const [transportFrom, setTransportFrom] = useState('Mumbai')

  // Transport details are populated only after a trip is generated
  // successfully (or when the user opens an already-saved trip).
  const [generatedTransportDetails, setGeneratedTransportDetails] = useState<{
    destination: string
    startDate: string
    travelers: number
  } | null>(null)

  // Manual values override the generated trip details when edited.
  const [manualTransportTo, setManualTransportTo] = useState<string | null>(null)
  const [manualTransportDate, setManualTransportDate] = useState<string | null>(null)
  const [manualTransportTravelers, setManualTransportTravelers] = useState<number | null>(null)

  const [transportNotice, setTransportNotice] = useState('')
  const [transportLoading, setTransportLoading] = useState(false)
  const [transportError, setTransportError] = useState('')
  const [transportResults, setTransportResults] =
    useState<TransportSearchResult | null>(null)
  const [transportSort, setTransportSort] = useState<'recommended' | 'cheapest' | 'fastest'>('recommended')
  const [transportModeFilter, setTransportModeFilter] = useState<'all' | 'train' | 'flight' | 'bus' | 'car-cab'>('all')
  const [transportFareFilter, setTransportFareFilter] = useState<'all' | 'listed' | 'estimated'>('all')

  // Do not read live planner inputs here. Use only the last successful trip.
  const transportTo =
    manualTransportTo ?? generatedTransportDetails?.destination ?? ''
  const transportDate =
    manualTransportDate ?? generatedTransportDetails?.startDate ?? ''
  const transportTravelers =
    manualTransportTravelers ?? generatedTransportDetails?.travelers ?? null

  // ========================================
  // AUTHENTICATION STATES
  // ========================================

  const [user, setUser] = useState<User | null>(null)
  const [authChecking, setAuthChecking] = useState(true)
  const [authModal, setAuthModal] = useState(false)
  const [authMode, setAuthMode] = useState<'login' | 'signup'>('login')

  const [authName, setAuthName] = useState('')
  const [authEmail, setAuthEmail] = useState('')
  const [authPassword, setAuthPassword] = useState('')

  const [authError, setAuthError] = useState('')
  const [authSuccess, setAuthSuccess] = useState('')
  const [authLoading, setAuthLoading] = useState(false)

  const [profileMenu, setProfileMenu] = useState(false)

  // ========================================
  // FIREBASE AUTHENTICATION LISTENER
  // ========================================

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(
      auth,
      currentUser => {
        setUser(currentUser)
        setAuthChecking(false)
      }
    )

    return unsubscribe
  }, [])

  // ========================================
  // LOAD USER'S SAVED TRIPS
  // ========================================

  useEffect(() => {
    let cancelled = false

    async function loadSavedTrips() {

      if (!user) {
        setSavedTrips([])
        return
      }

      try {
        const tripsRef = collection(db, 'trips')

        const tripsQuery = query(
          tripsRef,
          where('userId', '==', user.uid),
          orderBy('createdAt', 'desc')
        )

        const snapshot = await getDocs(tripsQuery)

        if (cancelled) return

        const trips = snapshot.docs.map(item => ({
          ...item.data(),
          id: item.id
        })) as Trip[]

        setSavedTrips(trips)

      } catch (err) {
        console.error('Firestore loading error:', err)

        if (!cancelled) {
          setError(
            'Unable to load saved trips. Please try again.'
          )
        }
      }
    }

    loadSavedTrips()

    return () => {
      cancelled = true
    }

  }, [user])

  // ========================================
  // CHECK IF CURRENT TRIP IS SAVED
  // ========================================

  const isSaved = useMemo(
    () => !!trip && savedTrips.some(item => item.id === trip.id),
    [trip, savedTrips]
  )

  // ========================================
  // INTEREST SELECTION
  // ========================================

  const toggleInterest = (item: string) => {
    setInterests(old =>
      old.includes(item)
        ? old.filter(x => x !== item)
        : [...old, item]
    )
  }

  // ========================================
  // SIGN UP / SIGN IN
  // ========================================

  async function handleAuthSubmit(
    event: FormEvent<HTMLFormElement>
  ) {
    event.preventDefault()

    setAuthError('')
    setAuthSuccess('')
    setAuthLoading(true)

    try {

      if (authMode === 'signup') {

        const result = await createUserWithEmailAndPassword(
          auth,
          authEmail.trim(),
          authPassword
        )

        await updateProfile(result.user, {
          displayName: authName.trim()
        })

      } else {

        await signInWithEmailAndPassword(
          auth,
          authEmail.trim(),
          authPassword
        )

      }

      setAuthModal(false)
      setAuthPassword('')
      setAuthName('')

      setNotice(
        authMode === 'signup'
          ? 'Your Tripora account has been created!'
          : 'Welcome back to Tripora!'
      )

    } catch (err: any) {

      const messages: Record<string, string> = {
        'auth/email-already-in-use':
          'This email is already registered.',

        'auth/invalid-credential':
          'Incorrect email or password.',

        'auth/weak-password':
          'Password must contain at least 6 characters.',

        'auth/invalid-email':
          'Please enter a valid email address.',

        'auth/too-many-requests':
          'Too many attempts. Please try again later.'
      }

      setAuthError(
        messages[err.code] ||
        err.message ||
        'Authentication failed.'
      )

    } finally {
      setAuthLoading(false)
    }
  }

  // ========================================
  // GOOGLE SIGN IN
  // ========================================

  async function handleGoogleLogin() {

    setAuthError('')
    setAuthSuccess('')
    setAuthLoading(true)

    try {

      const provider = new GoogleAuthProvider()

      await signInWithPopup(auth, provider)

      setAuthModal(false)

      setNotice('Successfully signed in with Google!')

    } catch (err: any) {

      setAuthError(
        err.message || 'Google sign-in failed.'
      )

    } finally {
      setAuthLoading(false)
    }
  }

  // ========================================
  // FORGOT PASSWORD
  // ========================================

  async function handleForgotPassword() {

    if (!authEmail.trim()) {
      setAuthError('Enter your email address first.')
      setAuthSuccess('')
      return
    }

    setAuthError('')
    setAuthSuccess('')

    try {

      await sendPasswordResetEmail(
        auth,
        authEmail.trim()
      )

      setAuthSuccess(
        'Password reset email sent. Please check your inbox.'
      )

    } catch (err: any) {

      setAuthError(
        err.message || 'Unable to send reset email.'
      )

    }
  }

  // ========================================
  // LOGOUT
  // ========================================

  async function handleLogout() {

    try {

      await signOut(auth)

      setProfileMenu(false)
      setActiveTab('planner')
      setTrip(null)
      setGeneratedTransportDetails(null)
      setManualTransportTo(null)
      setManualTransportDate(null)
      setManualTransportTravelers(null)
      setTransportNotice('')

      setNotice('You have signed out successfully.')

    } catch (err: any) {

      setError(
        err.message || 'Unable to sign out.'
      )

    }
  }

  // ========================================
  // TRANSPORT SEARCH
  // ========================================

  async function handleTransportSearch(
    event: FormEvent<HTMLFormElement>
  ) {
    event.preventDefault()
    setTransportNotice('')
    setTransportError('')
    setTransportResults(null)

    const from = transportFrom.trim()
    const to = transportTo.trim()

    if (!from || !to) {
      setTransportError(
        'Please enter both your starting city and destination.'
      )
      return
    }

    if (from.toLowerCase() === to.toLowerCase()) {
      setTransportError(
        'Starting city and destination cannot be the same.'
      )
      return
    }

    if (!transportDate) {
      setTransportError('Please select your journey date.')
      return
    }

    if (transportDate < getLocalDate()) {
      setTransportError('Please select today or a future journey date.')
      return
    }

    if (transportDate > getMaxTransportDate()) {
      setTransportError(
        'Transport search is currently available up to 180 days ahead.'
      )
      return
    }

    if (!transportTravelers) {
      setTransportError('Please select the number of travellers.')
      return
    }

    if (transportTravelers > 9) {
      setTransportError(
        'The transport provider currently supports up to 9 travellers per search.'
      )
      return
    }

    setTransportLoading(true)

    try {
      const apiBase = 'https://yaanmitra.in/api/public/v1'

      // Resolve city names first so spelling variations and aliases work.
      async function resolvePlace(city: string) {
        const response = await fetch(
          `${apiBase}/places?q=${encodeURIComponent(city)}`
        )

        let payload: any
        try {
          payload = await response.json()
        } catch {
          throw new Error('The transport provider returned an invalid place response.')
        }

        if (!response.ok) {
          throw new Error(
            payload.error || `Unable to find the city: ${city}.`
          )
        }

        const places = Array.isArray(payload.places) ? payload.places : []
        const normalizedCity = city.toLowerCase()
        const exactMatch = places.find((place: any) =>
          String(place.name || '').toLowerCase() === normalizedCity ||
          String(place.id || '').toLowerCase() === normalizedCity
        )
        const selectedPlace = exactMatch || places[0]

        if (!selectedPlace?.id || !selectedPlace?.name) {
          throw new Error(
            `No matching city was found for "${city}". Try a nearby major city or a more specific name.`
          )
        }

        return selectedPlace as { id: string; name: string }
      }

      const [fromPlace, toPlace] = await Promise.all([
        resolvePlace(from),
        resolvePlace(to)
      ])

      if (fromPlace.id === toPlace.id) {
        throw new Error(
          'The starting city and destination resolved to the same place. Please check the city names.'
        )
      }

      const params = new URLSearchParams({
        date: transportDate,
        passengers: String(transportTravelers)
      })

      const routeResponse = await fetch(
        `${apiBase}/routes/${encodeURIComponent(fromPlace.id)}/${encodeURIComponent(toPlace.id)}?${params.toString()}`
      )

      let routePayload: any
      try {
        routePayload = await routeResponse.json()
      } catch {
        throw new Error('The transport provider returned an invalid search response.')
      }

      if (!routeResponse.ok) {
        if (routeResponse.status === 429) {
          throw new Error(
            routePayload.error || 'Transport search limit reached. Please wait a little before searching again.'
          )
        }

        if (routeResponse.status === 503) {
          throw new Error(
            routePayload.error || 'Live transport search is busy right now. Please try again shortly.'
          )
        }

        if (routeResponse.status === 504) {
          throw new Error(
            routePayload.error || 'The live search is taking longer than expected. Please try again in about a minute.'
          )
        }

        throw new Error(
          routePayload.error || 'Unable to find transport options for this route and date.'
        )
      }

      if (!Array.isArray(routePayload.modes)) {
        throw new Error('The transport provider returned incomplete journey data.')
      }

      setTransportResults(routePayload as TransportSearchResult)
      setTransportNotice(
        `Transport options found for ${fromPlace.name} to ${toPlace.name}. Check each operator's website before booking.`
      )

    } catch (err) {
      console.error('Transport search error:', err)
      setTransportError(
        err instanceof Error
          ? err.message
          : 'Unable to search transport right now. Please try again.'
      )
    } finally {
      setTransportLoading(false)
    }
  }

  // ========================================
  // GENERATE AI TRIP
  // ========================================

  async function generateTrip(
    event: FormEvent<HTMLFormElement>
  ) {

    event.preventDefault()

    setError('')
    setNotice('')

    if (!destination.trim()) {
      setError('Please enter your destination.')
      return
    }

    if (
      !Number.isFinite(Number(budget)) ||
      Number(budget) < 1000
    ) {
      setError(
        'Please enter a budget of at least ₹1,000.'
      )
      return
    }

    if (days < 1 || days > 14) {
      setError('Choose between 1 and 14 days.')
      return
    }

    if (travelers < 1 || travelers > 20) {
      setError('Please select a valid number of travellers.')
      return
    }

    if (startDate && startDate < getLocalDate()) {
      setError('Please select today or a future start date.')
      return
    }

    setLoading(true)

    try {

      const response = await fetch(
        `${API_URL}/api/trips/generate`,
        {
          method: 'POST',

          headers: {
            'Content-Type': 'application/json'
          },

          body: JSON.stringify({
            destination: destination.trim(),
            days,
            travelers,
            budget: Number(budget),
            travelStyle: style,
            interests,
            startDate,
            transport
          })
        }
      )

      let payload: any

      try {
        payload = await response.json()
      } catch {
        throw new Error(
          'The server returned an invalid response.'
        )
      }

      if (!response.ok) {
        throw new Error(
          payload.error ||
          'Trip generation failed. Check your AI server.'
        )
      }

      if (
        !payload.trip ||
        !Array.isArray(payload.trip.itinerary) ||
        !Array.isArray(payload.trip.budgetBreakdown) ||
        !Array.isArray(payload.trip.stays) ||
        !Array.isArray(payload.trip.localTips)
      ) {
        throw new Error(
          'The AI returned an incomplete trip. Please try again.'
        )
      }

      const generated =
        payload.trip as Omit<
          Trip,
          'id' | 'createdAt' | 'userId'
        >

      const nextTrip: Trip = {

        ...generated,

        id: crypto.randomUUID(),

        createdAt: new Date().toISOString(),

        destination: destination.trim(),

        days,

        travelers,

        budget: Number(budget),

        travelStyle: style,

        startDate,

        transport,

        interests
      }

      setTrip(nextTrip)

      // Update Transport Finder only after the AI trip is fully validated.
      // A failed generation leaves the previous transport details unchanged.
      setGeneratedTransportDetails({
        destination: nextTrip.destination,
        startDate: nextTrip.startDate,
        travelers: nextTrip.travelers
      })
      setManualTransportTo(null)
      setManualTransportDate(null)
      setManualTransportTravelers(null)
      setTransportNotice('Transport details have been updated from your newly generated trip.')

      setNotice(
        'Your itinerary is ready. Verify live prices before booking.'
      )

      window.setTimeout(() => {
        document.getElementById('results')?.scrollIntoView({
          behavior: 'smooth'
        })
      }, 100)

    } catch (err) {

      setError(
        err instanceof Error
          ? err.message
          : 'Something went wrong. Please try again.'
      )

    } finally {
      setLoading(false)
    }
  }

  // ========================================
  // SAVE TRIP TO FIRESTORE
  // ========================================

  async function saveCurrentTrip() {

    if (!trip || isSaved || savingTrip) return

    if (!user) {

      setAuthMode('login')
      setAuthError('Please sign in to save your trips.')
      setAuthSuccess('')
      setAuthModal(true)

      return
    }

    setSavingTrip(true)
    setError('')

    try {

      const { id: _temporaryId, ...tripData } = trip

      const docRef = await addDoc(
        collection(db, 'trips'),
        {
          ...tripData,
          userId: user.uid
        }
      )

      const savedTrip: Trip = {
        ...tripData,
        id: docRef.id,
        userId: user.uid
      }

      setSavedTrips(old => [
        savedTrip,
        ...old
      ])

      setTrip(savedTrip)

      setNotice(
        'Your trip has been saved to your Tripora account!'
      )

    } catch (err) {

      console.error('Firestore save error:', err)

      setError(
        'Unable to save your trip. Check your Firestore rules.'
      )

    } finally {
      setSavingTrip(false)
    }
  }

  // ========================================
  // DELETE SAVED TRIP
  // ========================================

  async function removeSaved(id: string) {

    if (!user || deletingTripId) return

    setDeletingTripId(id)
    setError('')

    try {

      await deleteDoc(
        doc(db, 'trips', id)
      )

      setSavedTrips(old =>
        old.filter(item => item.id !== id)
      )

      if (trip?.id === id) {
        setTrip(null)
      }

      setNotice('Trip deleted successfully.')

    } catch (err) {

      console.error('Firestore delete error:', err)

      setError('Unable to delete this trip.')

    } finally {
      setDeletingTripId(null)
    }
  }

  // ========================================
  // OPEN SAVED TRIP
  // ========================================

  function showTrip(item: Trip) {

    setTrip(item)
    setGeneratedTransportDetails({
      destination: item.destination,
      startDate: item.startDate || '',
      travelers: item.travelers
    })
    setManualTransportTo(null)
    setManualTransportDate(null)
    setManualTransportTravelers(null)
    setTransportNotice('Transport details have been loaded from this saved trip.')
    setActiveTab('planner')

    window.setTimeout(() => {

      document.getElementById('results')?.scrollIntoView({
        behavior: 'smooth'
      })

    }, 100)
  }

  // ========================================
  // EXPORT TRIP AS PDF
  // ========================================

  function downloadTripPDF() {
    if (!trip) return

    const escapeHtml = (value: unknown) =>
      String(value ?? '').replace(/[&<>"']/g, character => ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;'
      }[character] as string))

    const itineraryHtml = trip.itinerary.map(day => `
      <section class="day">
        <div class="day-label">DAY ${escapeHtml(day.day)}</div>
        <h2>${escapeHtml(day.title)}</h2>
        ${day.activities.map(place => `
          <article class="activity">
            <h3>${escapeHtml(place.name)}</h3>
            <p>${escapeHtml(place.description)}</p>
            <div class="meta">
              ${place.bestTime ? `<span>${escapeHtml(place.bestTime)}</span>` : ''}
              ${place.duration ? `<span>${escapeHtml(place.duration)}</span>` : ''}
              ${place.estimatedCost ? `<span>${escapeHtml(place.estimatedCost)}</span>` : ''}
              ${place.category ? `<span>${escapeHtml(place.category)}</span>` : ''}
            </div>
          </article>
        `).join('')}
      </section>
    `).join('')

    const budgetHtml = trip.budgetBreakdown.map(item => `
      <tr>
        <td>${escapeHtml(item.category)}</td>
        <td>${escapeHtml(item.amount)}</td>
      </tr>
    `).join('')

    const staysHtml = trip.stays.map(stay => `
      <article class="stay">
        <h3>${escapeHtml(stay.name)}</h3>
        <p><strong>${escapeHtml(stay.area)}</strong> · ${escapeHtml(stay.estimatedPrice)}</p>
        <p>${escapeHtml(stay.description)}</p>
        ${stay.rating ? `<small>${escapeHtml(stay.rating)}</small>` : ''}
      </article>
    `).join('')

    const tipsHtml = trip.localTips.map(tip =>
      `<li>${escapeHtml(tip)}</li>`
    ).join('')

    const sourceLabel = trip.generationSource === 'gemini'
      ? 'Gemini AI generated'
      : trip.generationSource === 'fallback'
        ? 'Tripora Smart Fallback'
        : 'Tripora trip plan'

    const printWindow = window.open('', '_blank', 'width=900,height=700')

    if (!printWindow) {
      setError('Please allow pop-ups for Tripora to create your PDF.')
      return
    }

    const htmlDocument = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Tripora - ${escapeHtml(trip.destination)} Itinerary</title>
  <style>
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 36px;
      color: #263c34;
      background: #fff;
      font-family: Arial, Helvetica, sans-serif;
      line-height: 1.55;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .document { max-width: 850px; margin: 0 auto; }
    .brand { color: #39745d; font-size: 13px; font-weight: 700; letter-spacing: 3px; }
    .hero { padding: 24px 0 20px; border-bottom: 2px solid #e5eee8; }
    h1 { margin: 8px 0; font-family: Georgia, serif; font-size: 34px; }
    .sub { color: #6c7c74; margin: 8px 0; }
    .source { display: inline-block; margin-top: 8px; padding: 5px 10px; border-radius: 20px; background: #edf5ef; color: #39745d; font-size: 11px; font-weight: 700; }
    .summary { margin: 22px 0; padding: 16px; background: #f5f8f5; border-radius: 8px; }
    h2 { font-size: 20px; margin: 8px 0 14px; }
    h3 { font-size: 15px; margin: 0 0 5px; }
    .section-title { margin: 28px 0 12px; padding-bottom: 8px; border-bottom: 1px solid #dfe8e1; }
    .day { margin: 24px 0; page-break-inside: avoid; }
    .day-label { color: #66947d; font-size: 11px; font-weight: 700; letter-spacing: 2px; }
    .activity, .stay { padding: 12px 0; border-bottom: 1px solid #edf0ed; page-break-inside: avoid; }
    p { margin: 5px 0; color: #586a60; }
    .meta { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 8px; color: #668171; font-size: 11px; }
    .meta span { padding: 3px 7px; background: #f0f5f1; border-radius: 4px; }
    .budget { width: 100%; border-collapse: collapse; margin-top: 10px; }
    .budget td { padding: 10px 8px; border-bottom: 1px solid #e8eee9; }
    .budget td:last-child { text-align: right; font-weight: 700; }
    .total { margin-top: 12px; padding: 14px; background: #eff5f0; border-radius: 8px; font-weight: 700; }
    li { margin: 8px 0; color: #586a60; }
    .footer { margin-top: 35px; padding-top: 12px; border-top: 1px solid #e5eee8; color: #87938c; font-size: 10px; }
    @page { size: A4; margin: 14mm; }
    @media print {
      body { padding: 0; }
      .no-print { display: none !important; }
      .day { break-inside: avoid; }
    }
  </style>
</head>
<body>
  <div class="document">
    <div class="brand">TRIPORA</div>
    <header class="hero">
      <h1>${escapeHtml(trip.destination)} Travel Itinerary</h1>
      <p class="sub">${escapeHtml(trip.days)} days · ${escapeHtml(trip.travelers)} travellers · ${escapeHtml(trip.travelStyle)} travel style</p>
      <p class="sub">Start date: ${escapeHtml(trip.startDate || 'Not specified')} · Transport: ${escapeHtml(trip.transport || 'Flexible')}</p>
      <span class="source">${escapeHtml(sourceLabel)}</span>
    </header>

    <div class="summary">${escapeHtml(trip.summary)}</div>

    <h2 class="section-title">Budget Guide</h2>
    <table class="budget"><tbody>${budgetHtml}</tbody></table>
    <div class="total">Estimated total: ${escapeHtml(trip.totalEstimatedCost)}</div>

    <h2 class="section-title">Day-wise Itinerary</h2>
    ${itineraryHtml}

    <h2 class="section-title">Stay Ideas</h2>
    ${staysHtml}

    <h2 class="section-title">Local Tips</h2>
    <ul>${tipsHtml}</ul>

    <div class="footer">
      Prepared with Tripora. Travel costs, accommodation details and activities are estimates or suggestions.
      Verify current prices, opening hours, availability and local conditions before booking or travelling.
    </div>
    <div class="no-print" style="margin-top:24px;">
      <button onclick="window.print()">Print / Save as PDF</button>
    </div>
  </div>
  <script>
    window.addEventListener('load', () => {
      setTimeout(() => window.print(), 350);
    });
  </script>
</body>
</html>`

    printWindow.document.open()
    printWindow.document.write(htmlDocument)
    printWindow.document.close()
    printWindow.focus()
  }

  // ========================================
  // EXPORT TRIP AS TEXT
  // ========================================

  function downloadTrip() {

    if (!trip) return

    const lines = [

      `TRIPORA — ${trip.destination}`,

      `${trip.days} days · ${trip.travelers} travellers · ${trip.travelStyle} style`,

      '',

      trip.summary,

      '',

      `Estimated total: ${trip.totalEstimatedCost}`,

      '',

      'BUDGET BREAKDOWN',

      ...trip.budgetBreakdown.map(
        item => `${item.category}: ${item.amount}`
      ),

      '',

      'ITINERARY',

      ...trip.itinerary.flatMap(day => [

        `DAY ${day.day}: ${day.title}`,

        ...day.activities.map(
          place => `• ${place.name} — ${place.description}`
        ),

        ''

      ]),

      'STAY OPTIONS',

      ...trip.stays.map(
        stay => `${stay.name} — ${stay.area} — ${stay.estimatedPrice}`
      ),

      '',

      'LOCAL TIPS',

      ...trip.localTips.map(
        tip => `• ${tip}`
      ),

      '',

      'Planning estimates only. Verify prices before booking.'
    ]

    const blob = new Blob(
      [lines.join('\n')],
      {
        type: 'text/plain;charset=utf-8'
      }
    )

    const url = URL.createObjectURL(blob)

    const link = document.createElement('a')

    link.href = url

    link.download =
      `Tripora-${trip.destination.replace(/[^a-z0-9]+/gi, '-')}.txt`

    document.body.appendChild(link)

    link.click()

    document.body.removeChild(link)

    URL.revokeObjectURL(url)
  }

  // ========================================
  // INTEREST OPTIONS
  // ========================================

  const interestsList = [
    'Culture',
    'Food',
    'Nature',
    'Adventure',
    'Shopping',
    'Beaches',
    'History',
    'Nightlife'
  ]

  const transportDisplayGroups = [
    { key: 'train', title: 'Train', modes: ['train'], icon: '🚆' },
    { key: 'flight', title: 'Flight', modes: ['flight'], icon: '✈️' },
    { key: 'bus', title: 'Bus', modes: ['bus'], icon: '🚌' },
    { key: 'car-cab', title: 'Car / Cab', modes: ['cab', 'selfdrive'], icon: '🚘' }
  ]

  // Flatten provider results so users can compare every transport mode together.
  const allTransportOptions = (transportResults?.modes || []).flatMap(group => {
    const displayGroup = transportDisplayGroups.find(item => item.modes.includes(group.mode))
    if (!displayGroup) return []

    return (group.options || []).map(option => ({
      ...option,
      displayGroupKey: displayGroup.key,
      displayGroupTitle: displayGroup.title,
      displayGroupIcon: displayGroup.icon
    }))
  })

  const lowestListedTransportOption = allTransportOptions
    .filter(option => option.fare === 'listed' && Number.isFinite(option.price))
    .sort((a, b) => a.price - b.price)[0]

  const visibleTransportOptions = allTransportOptions
    .filter(option => transportModeFilter === 'all' || option.displayGroupKey === transportModeFilter)
    .filter(option => transportFareFilter === 'all' || option.fare === transportFareFilter)
    .sort((a, b) => {
      if (transportSort === 'cheapest') return a.price - b.price
      if (transportSort === 'fastest') return a.durationMin - b.durationMin
      return 0
    })

  // ========================================
  // UI START
  // ========================================

  return (

    <div className="app-shell">

      <style>{`
        .transport-live-results { margin: 24px 0; padding: 22px; border: 1px solid #e7e3dc; border-radius: 18px; background: #fff; }
        .transport-live-heading { display: flex; flex-wrap: wrap; align-items: flex-start; justify-content: space-between; gap: 12px; margin-bottom: 18px; }
        .transport-live-heading h3 { margin: 0 0 6px; font-size: 1.35rem; }
        .transport-live-meta { color: #716d66; font-size: .88rem; }
        .transport-data-tag { display: inline-flex; align-items: center; border-radius: 999px; padding: 6px 10px; background: #f2f0eb; color: #514b40; font-size: .75rem; font-weight: 700; text-transform: uppercase; letter-spacing: .04em; }
        .transport-highlight-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; margin: 16px 0 22px; }
        .transport-highlight { padding: 13px 15px; border-radius: 12px; background: #f7f5f0; min-width: 0; }
        .transport-highlight small { display: block; color: #716d66; margin-bottom: 5px; }
        .transport-highlight b { display: block; overflow-wrap: anywhere; }
        .transport-compare-toolbar { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px; margin: 18px 0; }
        .transport-compare-control { display: flex; flex-direction: column; gap: 6px; color: #716d66; font-size: .78rem; font-weight: 700; }
        .transport-compare-control select { width: 100%; min-width: 0; border: 1px solid #e4dfd6; border-radius: 10px; padding: 10px 11px; background: #fff; color: #292720; font: inherit; font-size: .88rem; }
        .transport-compare-summary { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 8px; margin: 8px 0 12px; color: #716d66; font-size: .84rem; }
        .transport-compare-list { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
        .transport-compare-card { border: 1px solid #ece8e1; border-radius: 14px; padding: 15px; min-width: 0; }
        .transport-compare-card.is-lowest-listed { border-color: #b7a17b; background: #fffdf8; }
        .transport-compare-card-top { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: flex-start; gap: 10px; }
        .transport-compare-card-top b { overflow-wrap: anywhere; }
        .transport-compare-mode { display: inline-flex; gap: 5px; align-items: center; margin-bottom: 8px; color: #716d66; font-size: .76rem; font-weight: 700; }
        .transport-lowest-tag { display: inline-block; margin-top: 7px; border-radius: 999px; padding: 4px 8px; background: #f0e8d8; color: #6b512b; font-size: .7rem; font-weight: 800; }
        .transport-live-option { padding: 13px 0; border-top: 1px solid #eeeae4; }
        .transport-live-option:first-of-type { border-top: 0; padding-top: 0; }
        .transport-live-option-title { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 8px; }
        .transport-live-option-title b { overflow-wrap: anywhere; }
        .transport-live-price { font-weight: 800; white-space: nowrap; }
        .transport-live-detail { color: #716d66; font-size: .82rem; line-height: 1.55; margin-top: 7px; }
        .transport-live-badges { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 8px; }
        .transport-live-badge { border-radius: 999px; padding: 4px 8px; background: #f3f1ec; color: #625d54; font-size: .72rem; }
        .transport-live-links { display: flex; flex-wrap: wrap; gap: 12px; margin-top: 10px; }
        .transport-live-links a { color: #745b37; font-size: .82rem; font-weight: 700; text-decoration: underline; text-underline-offset: 3px; }
        .transport-live-note { margin: 14px 0 0; color: #716d66; font-size: .82rem; line-height: 1.55; }
        .transport-live-error { margin: 14px 0; padding: 12px 14px; border-radius: 10px; background: #fff1ef; color: #9b3025; }
        .transport-live-success { margin: 14px 0; padding: 12px 14px; border-radius: 10px; background: #f1f7ef; color: #38623a; }
        .transport-live-empty { color: #716d66; font-size: .85rem; }
        .generation-source-tag { display: inline-flex; align-items: center; gap: 7px; width: fit-content; margin-top: 10px; padding: 7px 11px; border-radius: 999px; font-size: .76rem; font-weight: 750; letter-spacing: .01em; }
        .generation-source-tag::before { content: ''; width: 7px; height: 7px; border-radius: 50%; background: currentColor; }
        .generation-source-tag.is-gemini { color: #256b4b; background: #eaf4ed; }
        .generation-source-tag.is-fallback { color: #79551d; background: #f8f0df; }
        @media (max-width: 760px) { .transport-compare-toolbar, .transport-compare-list { grid-template-columns: 1fr; } .transport-highlight-grid { grid-template-columns: 1fr; } .transport-live-results { padding: 16px; } }
      `}</style>

      {/* HEADER */}

      <header className="site-header">

        <a
          className="brand"
          href="#home"
          onClick={() => setActiveTab('planner')}
        >

          <span className="brand-mark">
            <Compass size={22} />
          </span>

          <span>
            tripora<span className="brand-dot">.</span>
            <small>TRAVEL, THOUGHTFULLY</small>
          </span>

        </a>

        <button
          className="mobile-toggle"
          onClick={() => setMobileMenu(!mobileMenu)}
          aria-label={mobileMenu ? 'Close navigation menu' : 'Open navigation menu'}
          aria-expanded={mobileMenu}
          aria-controls="tripora-primary-navigation"
        >
          {mobileMenu ? <X /> : <Menu />}
        </button>

        <nav
          id="tripora-primary-navigation"
          className={
            mobileMenu
              ? 'nav-links nav-open'
              : 'nav-links'
          }
        >

          <a
            href="#how-it-works"
            onClick={() => setMobileMenu(false)}
          >
            How it works
          </a>

          <button
            className={
              activeTab === 'planner'
                ? 'nav-active'
                : ''
            }
            onClick={() => {
              setActiveTab('planner')
              setMobileMenu(false)
            }}
          >
            AI Trip Planner
          </button>

          <button
            className={
              activeTab === 'saved'
                ? 'nav-active'
                : ''
            }
            onClick={() => {

              if (!user) {
                setAuthMode('login')
                setAuthError('')
                setAuthSuccess('')
                setAuthModal(true)
                return
              }

              setActiveTab('saved')
              setMobileMenu(false)

            }}
          >
            My Trips

            <span className="saved-count">
              {savedTrips.length}
            </span>

          </button>

        </nav>

        <a
          className="header-cta"
          href="#planner"
          onClick={() => {
            setActiveTab('planner')
            setMobileMenu(false)
          }}
        >
          Plan a trip <ArrowUpRight size={16} />
        </a>

        {/* USER PROFILE */}

        {authChecking ? null : user ? (

          <div className="profile-wrapper">

            <button
              className="profile-button"
              onClick={() => setProfileMenu(!profileMenu)}
              aria-expanded={profileMenu}
              aria-label="Open account menu"
            >

              {user.photoURL ? (

                <img
                  src={user.photoURL}
                  alt="Profile"
                  className="profile-avatar"
                />

              ) : (

                <UserRound size={18} />

              )}

              <span>
                {user.displayName || user.email?.split('@')[0]}
              </span>

              <ChevronDown size={15} />

            </button>

            {profileMenu && (

              <div className="profile-dropdown">

                <p>{user.email}</p>

                <button onClick={handleLogout}>
                  <LogOut size={16} /> Sign Out
                </button>

              </div>

            )}

          </div>

        ) : (

          <div className="auth-header-buttons">

            <button
              className="signin-button"
              onClick={() => {
                setAuthMode('login')
                setAuthError('')
                setAuthSuccess('')
                setAuthModal(true)
              }}
            >
              Sign In
            </button>

            <button
              className="signup-button"
              onClick={() => {
                setAuthMode('signup')
                setAuthError('')
                setAuthSuccess('')
                setAuthModal(true)
              }}
            >
              Sign Up
            </button>

          </div>

        )}

      </header>

      {/* MAIN CONTENT */}

      {activeTab === 'planner' ? (

        <main id="home">

          {/* HERO */}

          <section className="hero-section">

            <div className="hero-copy">

              <div className="eyebrow">
                <Sparkles size={15} />
                YOUR PERSONAL AI TRAVEL COMPANION
              </div>

              <h1>
                Your next great<br />
                <em>escape starts here.</em>
              </h1>

              <p className="hero-description">
                Discover places that stay with you. Let AI shape a thoughtful itinerary around your budget, your pace and the experiences you love.
              </p>

              <div className="hero-actions">

                <a
                  className="primary-button"
                  href="#planner"
                >
                  Create my itinerary
                  <ArrowRight size={18} />
                </a>

                <span className="trust-note">

                  <span className="avatar-stack">
                    <i>✦</i>
                    <i>⌁</i>
                    <i>◎</i>
                  </span>

                  Made for curious travellers

                </span>

              </div>

              <div className="hero-stats">

                <div>
                  <strong>01</strong>
                  <span>Tell us your plans</span>
                </div>

                <div>
                  <strong>02</strong>
                  <span>Let AI shape the route</span>
                </div>

                <div>
                  <strong>03</strong>
                  <span>Explore with confidence</span>
                </div>

              </div>

            </div>

            <div
              className="hero-art"
              aria-label="Travel landscape illustration"
            >

              <div className="sun-disc" />
              <div className="landscape-back" />
              <div className="landscape-front" />

              <div className="art-label label-top">
                <MapPin size={15} />
                YOUR NEXT CHAPTER
              </div>

              <div className="art-label label-bottom">
                <span className="pulse-dot" />
                NEW PLACES. NEW PERSPECTIVES.
              </div>

              <div className="floating-card">

                <span className="floating-icon">
                  <Plane size={18} />
                </span>

                <span>
                  <b>Your journey, your way</b>
                  <small>Thoughtfully planned with AI</small>
                </span>

                <ArrowUpRight size={17} />

              </div>

            </div>

          </section>

          {/* FEATURED DESTINATIONS */}
          <section className="destination-discover" aria-label="Popular destination inspiration">
            <div className="discover-heading">
              <div>
                <span className="section-kicker">A LITTLE INSPIRATION</span>
                <h2>Somewhere worth <em>getting lost.</em></h2>
              </div>
              <p>Choose a starting point. Tripora will help shape the rest.</p>
            </div>
            <div className="destination-cards">
              <button type="button" className="destination-card destination-goa" onClick={() => { setDestination('Goa'); document.getElementById('planner')?.scrollIntoView({ behavior: 'smooth' }) }}>
                <span className="destination-card-tag">BEACH ESCAPE</span><span className="destination-card-bottom"><b>Goa</b><small>Sunsets · coast · slow days</small></span><span className="destination-card-arrow"><ArrowUpRight size={19}/></span>
              </button>
              <button type="button" className="destination-card destination-jaipur" onClick={() => { setDestination('Jaipur'); document.getElementById('planner')?.scrollIntoView({ behavior: 'smooth' }) }}>
                <span className="destination-card-tag">CULTURE & COLOUR</span><span className="destination-card-bottom"><b>Jaipur</b><small>Forts · markets · heritage</small></span><span className="destination-card-arrow"><ArrowUpRight size={19}/></span>
              </button>
              <button type="button" className="destination-card destination-manali" onClick={() => { setDestination('Manali'); document.getElementById('planner')?.scrollIntoView({ behavior: 'smooth' }) }}>
                <span className="destination-card-tag">MOUNTAIN AIR</span><span className="destination-card-bottom"><b>Manali</b><small>Hills · trails · fresh air</small></span><span className="destination-card-arrow"><ArrowUpRight size={19}/></span>
              </button>
            </div>
          </section>

          {/* TRIP PLANNER */}

          <section
            className="planner-section"
            id="planner"
          >

            <div className="section-kicker">
              LET'S MAKE IT HAPPEN
            </div>

            <div className="section-heading-row">

              <div>
                <h2>Where will you go?</h2>
                <p>
                  A few details are all we need to get started.
                </p>
              </div>

              <span className="step-indicator">
                <span>01</span> / 01 · YOUR TRIP
              </span>

            </div>

            <form
              className="planner-card"
              onSubmit={generateTrip}
            >

              <div className="form-grid">

                <label className="field field-wide">

                  <span className="field-label">
                    <MapPin size={16} />
                    DESTINATION
                  </span>

                  <input
                    value={destination}
                    onChange={e => setDestination(e.target.value)}
                    placeholder="e.g. Kyoto, Japan or Jaipur, India"
                    required
                  />

                </label>

                <label className="field">

                  <span className="field-label">
                    <CalendarDays size={16} />
                    START DATE
                  </span>

                  <input
                    type="date"
                    value={startDate}
                    onChange={e => setStartDate(e.target.value)}
                    min={getLocalDate()}
                  />

                </label>

                <label className="field">

                  <span className="field-label">
                    <Clock3 size={16} />
                    TRIP LENGTH
                  </span>

                  <div className="number-control">

                    <button
                      type="button"
                      onClick={() =>
                        setDays(Math.max(1, days - 1))
                      }
                    >
                      −
                    </button>

                    <strong>{days} days</strong>

                    <button
                      type="button"
                      onClick={() =>
                        setDays(Math.min(14, days + 1))
                      }
                    >
                      +
                    </button>

                  </div>

                </label>

                <label className="field">

                  <span className="field-label">
                    <Users size={16} />
                    TRAVELLERS
                  </span>

                  <select
                    value={travelers}
                    onChange={e =>
                      setTravelers(Number(e.target.value))
                    }
                  >

                    {[1, 2, 3, 4, 5, 6, 8, 10].map(n => (

                      <option value={n} key={n}>
                        {n} travellers
                      </option>

                    ))}

                  </select>

                  <ChevronDown
                    className="select-chevron"
                    size={16}
                  />

                </label>

                <label className="field">

                  <span className="field-label">
                    <Wallet size={16} />
                    TOTAL BUDGET (INR)
                  </span>

                  <div className="budget-input">

                    <span>₹</span>

                    <input
                      type="number"
                      min="1000"
                      step="500"
                      value={budget}
                      onChange={e => setBudget(e.target.value)}
                      required
                    />

                  </div>

                </label>

                <label className="field">

                  <span className="field-label">
                    <Car size={16} />
                    TRANSPORT PREFERENCE
                  </span>

                  <select
                    value={transport}
                    onChange={e => setTransport(e.target.value)}
                  >

                    {[
                      'Flexible',
                      'Public transport',
                      'Rental car',
                      'Private cab',
                      'Walking & cycling'
                    ].map(v => (

                      <option key={v}>
                        {v}
                      </option>

                    ))}

                  </select>

                  <ChevronDown
                    className="select-chevron"
                    size={16}
                  />

                </label>

              </div>

              <div className="form-divider" />

              {/* TRAVEL STYLE */}

              <div className="preference-row">

                <div>
                  <span className="field-label">
                    TRAVEL STYLE
                  </span>

                  <p>What kind of trip feels right?</p>
                </div>

                <div className="choice-group">

                  {[
                    'Budget',
                    'Balanced',
                    'Comfort',
                    'Luxury'
                  ].map(v => (

                    <button
                      type="button"
                      key={v}
                      onClick={() => setStyle(v)}
                      className={
                        style === v
                          ? 'choice selected'
                          : 'choice'
                      }
                    >
                      {v}
                    </button>

                  ))}

                </div>

              </div>

              <div className="form-divider" />

              {/* INTERESTS */}

              <div className="preference-row interests-row">

                <div>
                  <span className="field-label">
                    YOUR INTERESTS
                  </span>

                  <p>Pick what you'd love to experience.</p>
                </div>

                <div className="interest-chips">

                  {interestsList.map(item => (

                    <button
                      type="button"
                      key={item}
                      className={
                        interests.includes(item)
                          ? 'interest-chip picked'
                          : 'interest-chip'
                      }
                      onClick={() => toggleInterest(item)}
                    >

                      {interests.includes(item) && (
                        <Check size={13} />
                      )}

                      {item}

                    </button>

                  ))}

                </div>

              </div>

              {error && (
                <div className="error-message">
                  {error}
                </div>
              )}

              <div className="submit-row">

                <p>
                  <Sparkles size={15} />
                  AI-crafted ideas. You stay in control.
                </p>

                <button
                  className="primary-button generate-button"
                  disabled={loading}
                  type="submit"
                >

                  {loading ? (

                    <>
                      <LoaderCircle
                        className="spin"
                        size={18}
                      />
                      Creating your trip…
                    </>

                  ) : (

                    <>
                      Generate my trip
                      <ArrowRight size={18} />
                    </>

                  )}

                </button>

              </div>

            </form>

          </section>

          {/* TRANSPORT FINDER */}

          <section
            className="transport-section"
            id="transport"
          >

            <div className="section-kicker">
              FIND YOUR WAY THERE
            </div>

            <div className="section-heading-row">

              <div>
                <h2>Compare your travel options.</h2>
                <p>
                  Explore different ways to reach your destination.
                </p>
              </div>

              <span className="step-indicator">
                <span>02</span> / 02 · TRANSPORT
              </span>

            </div>

            <form
              className="transport-card"
              onSubmit={handleTransportSearch}
            >

              <div className="transport-form-grid">

                {/* FROM - ENTERED BY THE USER */}

                <label className="field">

                  <span className="field-label">
                    <MapPin size={16} />
                    FROM
                  </span>

                  <input
                    value={transportFrom}
                    onChange={e => setTransportFrom(e.target.value)}
                    placeholder="Starting city"
                    required
                  />

                </label>

                {/* TO - AUTO-FILLED, BUT EDITABLE */}

                <label className="field">

                  <span className="field-label">
                    <MapPin size={16} />
                    TO
                  </span>

                  <input
                    value={transportTo}
                    onChange={e => setManualTransportTo(e.target.value)}
                    placeholder="Generate a trip or enter a destination"
                    required
                  />

                </label>

                {/* DATE - AUTO-FILLED, BUT EDITABLE */}

                <label className="field">

                  <span className="field-label">
                    <CalendarDays size={16} />
                    JOURNEY DATE
                  </span>

                  <input
                    type="date"
                    value={transportDate}
                    onChange={e => setManualTransportDate(e.target.value)}
                    min={getLocalDate()}
                    max={getMaxTransportDate()}
                    required
                  />

                </label>

                {/* TRAVELLERS - AUTO-FILLED, BUT EDITABLE */}

                <label className="field">

                  <span className="field-label">
                    <Users size={16} />
                    TRAVELLERS
                  </span>

                  <select
                    value={transportTravelers ?? ''}
                    onChange={e =>
                      setManualTransportTravelers(
                        e.target.value ? Number(e.target.value) : null
                      )
                    }
                    required
                  >
                    <option value="" disabled>
                      Select travellers
                    </option>

                    {[1, 2, 3, 4, 5, 6, 7, 8, 9].map(n => (

                      <option key={n} value={n}>
                        {n} travellers
                      </option>

                    ))}

                  </select>

                </label>

              </div>

              <button
                type="button"
                className="secondary-button"
                disabled={!generatedTransportDetails}
                onClick={() => {
                  setManualTransportTo(null)
                  setManualTransportDate(null)
                  setManualTransportTravelers(null)
                  setTransportNotice('Destination, date and travellers have been restored from your generated trip.')
                }}
              >
                <Sparkles size={15} />
                Use generated trip details
              </button>

              {!generatedTransportDetails && (
                <p className="transport-disclaimer">
                  Generate a trip first to automatically fill the destination, date and travellers. You can also enter these details manually.
                </p>
              )}

              {transportNotice && (
                <div className="transport-live-success">
                  {transportNotice}
                </div>
              )}

              {transportError && (
                <div className="transport-live-error" role="alert">
                  {transportError}
                </div>
              )}

              <div className="transport-submit-row">

                <p>
                  <Sparkles size={15} />
                  Compare options and find the right journey.
                </p>

                <button
                  type="submit"
                  className="primary-button"
                  disabled={transportLoading}
                >
                  {transportLoading ? (
                    <>
                      <LoaderCircle className="spin" size={18} />
                      Searching live options…
                    </>
                  ) : (
                    <>
                      Search transport
                      <ArrowRight size={18} />
                    </>
                  )}
                </button>

              </div>

            </form>

            {transportResults && (
              <div className="transport-live-results" aria-live="polite">
                <div className="transport-live-heading">
                  <div>
                    <h3>
                      {transportResults.from.name} → {transportResults.to.name}
                    </h3>
                    <div className="transport-live-meta">
                      {new Date(`${transportResults.date}T00:00:00`).toLocaleDateString('en-IN', {
                        day: 'numeric', month: 'long', year: 'numeric'
                      })} · {transportResults.passengers} traveller(s) · Data read {transportResults.readAt ? new Date(transportResults.readAt).toLocaleString('en-IN') : 'time not supplied'}
                    </div>
                  </div>
                  <span className="transport-data-tag">
                    {transportResults.data === 'live' ? 'Live search' : 'Stored / cached data'}
                  </span>
                </div>

                {(transportResults.cheapest || transportResults.fastest) && (
                  <div className="transport-highlight-grid">
                    {transportResults.cheapest && (
                      <div className="transport-highlight">
                        <small>Cheapest option</small>
                        <b>{transportResults.cheapest.title}</b>
                        <span className="transport-live-detail">
                          {formatTransportPrice(transportResults.cheapest.price)} · {transportResults.cheapest.fare === 'listed' ? 'Listed fare' : 'Estimated fare'}
                        </span>
                      </div>
                    )}
                    {transportResults.fastest && (
                      <div className="transport-highlight">
                        <small>Fastest option</small>
                        <b>{transportResults.fastest.title}</b>
                        <span className="transport-live-detail">
                          {formatTransportDuration(transportResults.fastest.durationMin)} · {formatTransportPrice(transportResults.fastest.price)}
                        </span>
                      </div>
                    )}
                  </div>
                )}

                <div className="transport-compare-toolbar">
                  <label className="transport-compare-control">
                    SORT OPTIONS
                    <select value={transportSort} onChange={event => setTransportSort(event.target.value as typeof transportSort)}>
                      <option value="recommended">Recommended order</option>
                      <option value="cheapest">Lowest price first</option>
                      <option value="fastest">Shortest journey first</option>
                    </select>
                  </label>
                  <label className="transport-compare-control">
                    TRANSPORT TYPE
                    <select value={transportModeFilter} onChange={event => setTransportModeFilter(event.target.value as typeof transportModeFilter)}>
                      <option value="all">All transport</option>
                      <option value="train">Train</option>
                      <option value="flight">Flight</option>
                      <option value="bus">Bus</option>
                      <option value="car-cab">Car / Cab</option>
                    </select>
                  </label>
                  <label className="transport-compare-control">
                    FARE TYPE
                    <select value={transportFareFilter} onChange={event => setTransportFareFilter(event.target.value as typeof transportFareFilter)}>
                      <option value="all">All fares</option>
                      <option value="listed">Listed fares only</option>
                      <option value="estimated">Estimated fares only</option>
                    </select>
                  </label>
                </div>

                <div className="transport-compare-summary">
                  <span>Showing {visibleTransportOptions.length} of {allTransportOptions.length} options</span>
                  <span>{transportSort === 'cheapest' ? 'Sorted by price' : transportSort === 'fastest' ? 'Sorted by journey duration' : 'Provider-recommended order'}</span>
                </div>

                {visibleTransportOptions.length > 0 ? (
                  <div className="transport-compare-list">
                    {visibleTransportOptions.map((option, index) => {
                      const sourceUrl = safeTransportUrl(option.source?.url)
                      const bookingLinks = (option.bookingLinks || [])
                        .map(link => ({ ...link, safeUrl: safeTransportUrl(link.url) }))
                        .filter(link => link.safeUrl)
                      const isLowestListed = option.fare === 'listed' &&
                        lowestListedTransportOption?.mode === option.mode &&
                        lowestListedTransportOption?.title === option.title &&
                        lowestListedTransportOption?.price === option.price

                      return (
                        <article
                          className={`transport-compare-card${isLowestListed ? ' is-lowest-listed' : ''}`}
                          key={`${option.mode}-${option.title}-${index}`}
                        >
                          <div className="transport-compare-mode">
                            <span>{option.displayGroupIcon}</span>
                            {option.displayGroupTitle}
                          </div>
                          <div className="transport-compare-card-top">
                            <b>{option.title}</b>
                            <span className="transport-live-price">{formatTransportPrice(option.price)}</span>
                          </div>
                          {isLowestListed && <span className="transport-lowest-tag">Lowest listed fare</span>}
                          {(option.operator || option.subtitle) && (
                            <div className="transport-live-detail">
                              {[option.operator, option.subtitle].filter(Boolean).join(' · ')}
                            </div>
                          )}
                          <div className="transport-live-detail">
                            {option.flexibleTime ? 'Departure: flexible' : `Departs: ${formatTransportDateTime(option.depart)}`}
                            {' · '}
                            {option.flexibleTime ? 'Arrival: flexible' : `Arrives: ${formatTransportDateTime(option.arrive)}`}
                            {' · '}
                            {formatTransportDuration(option.durationMin)}
                          </div>
                          <div className="transport-live-detail">
                            {option.pricePer === 'vehicle' ? 'Price for one vehicle' : 'Total fare for searched travellers'}
                            {option.stops !== undefined ? ` · ${option.stops} stop(s)` : ''}
                            {option.priceNote ? ` · ${option.priceNote}` : ''}
                          </div>
                          {option.classes && option.classes.length > 0 && (
                            <div className="transport-live-detail">
                              Classes: {option.classes.map(item => `${item.name} ${formatTransportPrice(item.price)}`).join(' · ')}
                            </div>
                          )}
                          <div className="transport-live-badges">
                            <span className="transport-live-badge">{option.fare === 'listed' ? 'Listed fare' : 'Estimated fare'}</span>
                            {option.mode === 'cab' && <span className="transport-live-badge">Cab</span>}
                            {option.mode === 'selfdrive' && <span className="transport-live-badge">Self-drive</span>}
                            {option.source?.name && <span className="transport-live-badge">Source: {option.source.name}</span>}
                          </div>
                          {(bookingLinks.length > 0 || sourceUrl) && (
                            <div className="transport-live-links">
                              {bookingLinks.map((link, linkIndex) => (
                                <a key={`${link.label}-${linkIndex}`} href={link.safeUrl || undefined} target="_blank" rel="noopener noreferrer">
                                  {link.label || 'Book with operator'} ↗
                                </a>
                              ))}
                              {sourceUrl && (
                                <a href={sourceUrl} target="_blank" rel="noopener noreferrer">View source ↗</a>
                              )}
                            </div>
                          )}
                        </article>
                      )
                    })}
                  </div>
                ) : (
                  <p className="transport-live-empty">
                    No options match these filters. Try changing the transport type or fare type.
                  </p>
                )}

                {transportResults.notes?.length > 0 && (
                  <div className="transport-live-note">
                    <b>Provider notes</b>
                    <ul>
                      {transportResults.notes.map((note, index) => (
                        <li key={index}>{note}</li>
                      ))}
                    </ul>
                  </div>
                )}

                <p className="transport-live-note">
                  {transportResults.attribution || "Data via Yaanmitra; fares from the named operators' public pages. Confirm before booking."}
                  {' '}Prices and availability can change. Confirm the final details on the operator’s website before paying.
                </p>
              </div>
            )}

            {!transportResults && (
              <>
                {/* TRANSPORT MODES */}

                <div className="transport-modes">

              <div className="transport-mode">
                <span>🚆</span>
                <b>Train</b>
                <small>Schedules and fares</small>
              </div>

              <div className="transport-mode">
                <span>
                  <Plane size={25} />
                </span>
                <b>Flight</b>
                <small>Flights and ticket prices</small>
              </div>

              <div className="transport-mode">
                <span>🚌</span>
                <b>Bus</b>
                <small>Routes and seat availability</small>
              </div>

              <div className="transport-mode">
                <span>
                  <Car size={25} />
                </span>
                <b>Car / Cab</b>
                <small>Distance and estimated cost</small>
              </div>

                </div>

                <p className="transport-disclaimer">
                  Transport data is provided by Yaanmitra and its named sources. Some fares are estimates or cached results; always confirm schedules, availability and final prices with the operator before booking.
                </p>
              </>
            )}

          </section>

          {/* TRIP RESULTS */}

          {trip && (

            <section
              className="results-section"
              id="results"
            >

              <div className="results-topline">

                <div>

                  <div className="section-kicker">
                    YOUR TRIP, TAKING SHAPE
                  </div>

                  {trip.generationSource && (
                    <span
                      className={`generation-source-tag ${
                        trip.generationSource === 'gemini'
                          ? 'is-gemini'
                          : 'is-fallback'
                      }`}
                    >
                      {trip.generationSource === 'gemini'
                        ? 'Gemini AI generated'
                        : 'Tripora Smart Fallback'}
                    </span>
                  )}

                  <h2>
                    {trip.destination}, <em>here you come.</em>
                  </h2>

                  <p>{trip.summary}</p>

                </div>

                <div className="result-actions">

                  <button
                    className={
                      isSaved
                        ? 'secondary-button saved'
                        : 'secondary-button'
                    }
                    onClick={saveCurrentTrip}
                    disabled={isSaved || savingTrip}
                  >

                    {savingTrip ? (

                      <LoaderCircle
                        size={16}
                        className="spin"
                      />

                    ) : (

                      <Bookmark size={16} />

                    )}

                    {savingTrip
                      ? 'Saving...'
                      : isSaved
                        ? 'Saved'
                        : 'Save trip'}

                  </button>

                  <button
                    className="secondary-button"
                    onClick={downloadTripPDF}
                  >
                    <Download size={16} />
                    Download PDF
                  </button>

                  <button
                    className="secondary-button"
                    onClick={downloadTrip}
                  >
                    <Download size={16} />
                    Export TXT
                  </button>

                </div>

              </div>

              {notice && (

                <div className="notice-message">
                  <Check size={16} />
                  {notice}
                </div>

              )}

              {/* TRIP OVERVIEW */}

              <div className="trip-overview">

                <div>
                  <span>TRIP LENGTH</span>
                  <b>{trip.days} days</b>
                </div>

                <div>
                  <span>TRAVELLERS</span>
                  <b>{trip.travelers} people</b>
                </div>

                <div>
                  <span>TRAVEL STYLE</span>
                  <b>{trip.travelStyle}</b>
                </div>

                <div>
                  <span>ESTIMATED TOTAL</span>
                  <b>{trip.totalEstimatedCost}</b>
                </div>

              </div>

              <div className="results-grid">

                {/* ITINERARY */}

                <div className="itinerary-column">

                  <div className="results-subhead">

                    <h3>
                      <Map size={19} />
                      Your itinerary
                    </h3>

                    <span>
                      {trip.itinerary.length} days mapped out
                    </span>

                  </div>

                  {trip.itinerary.map(day => (

                    <article
                      className="day-card"
                      key={`${trip.id}-${day.day}`}
                    >

                      <div className="day-heading">

                        <span className="day-number">
                          {String(day.day).padStart(2, '0')}
                        </span>

                        <div>
                          <small>DAY {day.day}</small>
                          <h4>{day.title}</h4>
                        </div>

                      </div>

                      {day.activities.length > 0 && (
                        <div
                          style={{
                            margin: '18px 0',
                            padding: '16px',
                            border: '1px solid var(--border, #e5e7eb)',
                            borderRadius: '16px',
                            background: 'var(--surface-soft, #f8fafc)'
                          }}
                        >
                          <div
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              gap: '12px',
                              flexWrap: 'wrap',
                              marginBottom: '12px'
                            }}
                          >
                            <div>
                              <div style={{ fontWeight: 700, fontSize: '14px' }}>
                                <Map size={15} style={{ display: 'inline', verticalAlign: 'middle', marginRight: '6px' }} />
                                Day {day.day} route
                              </div>
                              <div style={{ fontSize: '12px', opacity: 0.72, marginTop: '4px' }}>
                                {day.activities.length} {day.activities.length === 1 ? 'stop' : 'stops'} in suggested order
                              </div>
                            </div>

                            {buildDayRouteUrl(day, trip.destination) && (
                              <a
                                href={buildDayRouteUrl(day, trip.destination) || '#'}
                                target="_blank"
                                rel="noreferrer"
                                style={{
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                  gap: '7px',
                                  padding: '10px 13px',
                                  borderRadius: '10px',
                                  background: 'var(--primary, #2563eb)',
                                  color: '#ffffff',
                                  textDecoration: 'none',
                                  fontSize: '12px',
                                  fontWeight: 700
                                }}
                              >
                                Open interactive route
                                <ArrowUpRight size={14} />
                              </a>
                            )}
                          </div>

                          <div style={{ display: 'flex', flexDirection: 'column', gap: '9px' }}>
                            {day.activities.map((place, index) => (
                              <div
                                key={`route-${trip.id}-${day.day}-${index}`}
                                style={{
                                  display: 'flex',
                                  alignItems: 'center',
                                  gap: '10px',
                                  minWidth: 0
                                }}
                              >
                                <span
                                  style={{
                                    width: '25px',
                                    height: '25px',
                                    minWidth: '25px',
                                    borderRadius: '50%',
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    background: 'var(--primary, #2563eb)',
                                    color: '#ffffff',
                                    fontSize: '11px',
                                    fontWeight: 800
                                  }}
                                >
                                  {index + 1}
                                </span>
                                <span style={{ fontSize: '13px', fontWeight: 600 }}>
                                  {place.name}
                                </span>
                              </div>
                            ))}
                          </div>
                          <div style={{ fontSize: '11px', opacity: 0.68, marginTop: '12px' }}>
                            Google Maps will calculate the route between these stops. Check travel time and directions before leaving.
                          </div>
                        </div>
                      )}

                      <DayInteractiveMap
                        day={day}
                        destination={trip.destination}
                      />

                      <div className="activity-list">

                        {day.activities.map((place, index) => (

                          <div
                            className="activity-item"
                            key={`${place.name}-${index}`}
                          >

                            <span className="activity-dot" />

                            <div className="activity-content">

                              <div className="activity-title-row">

                                <b>{place.name}</b>

                                <span>
                                  {place.category || 'Experience'}
                                </span>

                              </div>

                              <p>{place.description}</p>

                              <div className="activity-meta">

                                {place.bestTime && (
                                  <span>
                                    <Sun size={13} />
                                    {place.bestTime}
                                  </span>
                                )}

                                {place.duration && (
                                  <span>
                                    <Clock3 size={13} />
                                    {place.duration}
                                  </span>
                                )}

                                {place.estimatedCost && (
                                  <span>
                                    <Wallet size={13} />
                                    {place.estimatedCost}
                                  </span>
                                )}

                              </div>

                              <a
                                className="map-link"
                                href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
                                  place.name + ' ' + trip.destination
                                )}`}
                                target="_blank"
                                rel="noreferrer"
                              >
                                View on map
                                <ArrowUpRight size={13} />
                              </a>

                            </div>

                          </div>

                        ))}

                      </div>

                    </article>

                  ))}

                </div>

                {/* TRIP SIDEBAR */}

                <aside className="trip-sidebar">

                  {/* BUDGET */}

                  <div className="side-card budget-card">

                    <div className="results-subhead">
                      <h3>
                        <Wallet size={18} />
                        Budget guide
                      </h3>
                    </div>

                    <p className="budget-total">
                      {trip.totalEstimatedCost}
                    </p>

                    <small>AI-estimated trip cost</small>

                    <div className="budget-lines">

                      {trip.budgetBreakdown.map((line, i) => (

                        <div key={`${line.category}-${i}`}>
                          <span>{line.category}</span>
                          <b>{line.amount}</b>
                        </div>

                      ))}

                    </div>

                    <p className="fine-print">
                      Estimates only. Actual prices vary by date,
                      availability and booking choices.
                    </p>

                  </div>

                  {/* STAYS */}

                  <div className="side-card">

                    <div className="results-subhead">
                      <h3>
                        <Hotel size={18} />
                        Stay ideas
                      </h3>
                    </div>

                    {trip.stays.map((stay, i) => (

                      <div
                        className="stay-item"
                        key={`${stay.name}-${i}`}
                      >

                        <div className="stay-icon">
                          <Hotel size={17} />
                        </div>

                        <div>

                          <b>{stay.name}</b>

                          <span>{stay.area}</span>

                          <small>
                            {stay.estimatedPrice} · {stay.rating || 'Rating not supplied'}
                          </small>

                          <p>{stay.description}</p>

                        </div>

                      </div>

                    ))}

                  </div>

                  {/* LOCAL TIPS */}

                  <div className="side-card tips-card">

                    <div className="results-subhead">
                      <h3>
                        <Sparkles size={18} />
                        Local tips
                      </h3>
                    </div>

                    {trip.localTips.map((tip, i) => (

                      <p
                        className="tip-line"
                        key={i}
                      >
                        <span>✦</span>
                        {tip}
                      </p>

                    ))}

                  </div>

                </aside>

              </div>

              <div className="disclaimer">

                <strong>Before you go:</strong>

                {' '}AI-generated recommendations can be inaccurate
                or outdated. Confirm venue details, safety guidance,
                entry fees, transport schedules and hotel availability
                through official sources before booking.

              </div>

            </section>

          )}

        </main>

      ) : (

        /* ====================================
           SAVED TRIPS PAGE
        ==================================== */

        <main className="saved-page">

          <div className="section-kicker">
            YOUR TRAVEL COLLECTION
          </div>

          <div className="saved-heading">

            <div>
              <h1>
                Trips worth <em>remembering.</em>
              </h1>

              <p>
                Your saved itineraries are stored in your Tripora account.
              </p>
            </div>

            <button
              className="primary-button"
              onClick={() => setActiveTab('planner')}
            >
              Plan another trip
              <Plus size={17} />
            </button>

          </div>

          {savedTrips.length ? (

            <div className="saved-grid">

              {savedTrips.map(item => (

                <article
                  className="saved-card"
                  key={item.id}
                >

                  <div className={`saved-card-art ${getDestinationImageClass(item.destination)}`}>

                    <span>
                      <MapPin size={16} />
                      {item.destination}
                    </span>

                    <div className="saved-art-icon">
                      <Plane size={32} />
                    </div>

                  </div>

                  <div className="saved-card-body">

                    <div className="saved-card-meta">

                      <span>{item.days} DAYS</span>

                      <span>{item.travelers} TRAVELLERS</span>

                      <span>
                        {(item.travelStyle || 'Balanced').toUpperCase()}
                      </span>

                    </div>

                    <h3>{item.destination}</h3>

                    <p>{item.summary}</p>

                    <div className="saved-card-bottom">

                      <b>{item.totalEstimatedCost}</b>

                      <div>

                        <button onClick={() => showTrip(item)}>
                          Open trip
                          <ArrowUpRight size={14} />
                        </button>

                        <button
                          className="delete-button"
                          onClick={() => removeSaved(item.id)}
                          disabled={deletingTripId === item.id}
                          aria-label="Delete saved trip"
                        >

                          {deletingTripId === item.id ? (

                            <LoaderCircle
                              size={15}
                              className="spin"
                            />

                          ) : (

                            <Trash2 size={15} />

                          )}

                        </button>

                      </div>

                    </div>

                  </div>

                </article>

              ))}

            </div>

          ) : (

            <div className="empty-state">

              <div className="empty-icon">
                <Heart size={27} />
              </div>

              <h2>No saved trips yet</h2>

              <p>
                When you create an itinerary, save it here
                to revisit it from any device.
              </p>

              <button
                className="primary-button"
                onClick={() => setActiveTab('planner')}
              >
                Create your first trip
                <ArrowRight size={17} />
              </button>

            </div>

          )}

        </main>

      )}

      {/* ====================================
          HOW IT WORKS
      ==================================== */}

      <section
        className="how-section"
        id="how-it-works"
      >

        <div className="section-kicker">
          A BETTER WAY TO GET THERE
        </div>

        <h2>
          Big on discovery.<br />
          <em>Light on planning.</em>
        </h2>

        <div className="how-grid">

          <div>

            <span className="how-icon">
              <MapPin />
            </span>

            <small>01 / YOUR DETAILS</small>

            <h3>Start with what matters</h3>

            <p>
              Tell us where you're headed, how long you have,
              your budget and what you enjoy.
            </p>

          </div>

          <div>

            <span className="how-icon">
              <Sparkles />
            </span>

            <small>02 / SMART SUGGESTIONS</small>

            <h3>A plan shaped around you</h3>

            <p>
              Tripora turns your preferences into a day-by-day
              itinerary and an estimated budget.
            </p>

          </div>

          <div>

            <span className="how-icon">
              <Palmtree />
            </span>

            <small>03 / GO EXPLORE</small>

            <h3>Make it your own</h3>

            <p>
              Review the ideas, check real-world details,
              save the plan and make the journey yours.
            </p>

          </div>

        </div>

      </section>

      {/* ====================================
          FOOTER
      ==================================== */}

      <footer className="site-footer">

        <a
          className="brand footer-brand"
          href="#home"
        >

          <span className="brand-mark">
            <Compass size={21} />
          </span>

          <span>
            tripora<span className="brand-dot">.</span>
            <small>TRAVEL, THOUGHTFULLY</small>
          </span>

        </a>

        <p>Explore More. Worry Less.</p>

        <span>
          © {new Date().getFullYear()} Tripora · Built for curious travellers
        </span>

      </footer>

      {/* ====================================
          TOAST
      ==================================== */}

      {notice && !trip && (
        <div className="toast-note">
          {notice}
        </div>
      )}

      {/* ====================================
          AUTHENTICATION MODAL
      ==================================== */}

      {authModal && (

        <div
          className="auth-overlay"
          onClick={() => setAuthModal(false)}
        >

          <div
            className="auth-modal"
            onClick={event => event.stopPropagation()}
          >

            <button
              className="auth-close"
              onClick={() => setAuthModal(false)}
              aria-label="Close authentication"
            >
              <X size={20} />
            </button>

            <div className="auth-logo">
              <Compass size={25} />
            </div>

            <h2>
              {authMode === 'login'
                ? 'Welcome back'
                : 'Create your account'}
            </h2>

            <p>
              {authMode === 'login'
                ? 'Sign in to continue your journey with Tripora.'
                : 'Join Tripora and start planning meaningful journeys.'}
            </p>

            <form onSubmit={handleAuthSubmit}>

              {authMode === 'signup' && (

                <input
                  type="text"
                  placeholder="Your full name"
                  value={authName}
                  onChange={e => setAuthName(e.target.value)}
                  required
                />

              )}

              <input
                type="email"
                placeholder="Email address"
                value={authEmail}
                onChange={e => setAuthEmail(e.target.value)}
                required
              />

              <input
                type="password"
                placeholder="Password (minimum 6 characters)"
                value={authPassword}
                onChange={e => setAuthPassword(e.target.value)}
                minLength={6}
                required
              />

              {authMode === 'login' && (

                <button
                  type="button"
                  className="forgot-password"
                  onClick={handleForgotPassword}
                >
                  Forgot password?
                </button>

              )}

              {authError && (
                <div className="error-message">
                  {authError}
                </div>
              )}

              {authSuccess && (
                <div className="notice-message">
                  {authSuccess}
                </div>
              )}

              <button
                className="primary-button auth-submit"
                type="submit"
                disabled={authLoading}
              >

                {authLoading
                  ? 'Please wait...'
                  : authMode === 'login'
                    ? 'Sign In'
                    : 'Create Account'}

              </button>

            </form>

            <div className="auth-divider">
              OR
            </div>

            <button
              className="google-auth-button"
              onClick={handleGoogleLogin}
              disabled={authLoading}
            >

              <svg
                width="18"
                height="18"
                viewBox="0 0 48 48"
                aria-hidden="true"
              >

                <path
                  fill="#EA4335"
                  d="M24 9.5c3.5 0 6.6 1.2 9 3.5l6.7-6.7C35.6 2.4 30.3 0 24 0 14.6 0 6.5 5.4 2.5 13.3l7.8 6.1C12.2 13.8 17.6 9.5 24 9.5Z"
                />

                <path
                  fill="#4285F4"
                  d="M46.1 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.4c-.6 3-2.3 5.5-4.8 7.2l7.4 5.7c4.4-4.1 7.1-10.1 7.1-17.4Z"
                />

                <path
                  fill="#FBBC05"
                  d="M10.3 28.6c-.5-1.4-.8-3-.8-4.6s.3-3.2.8-4.6l-7.8-6.1C.9 16.6 0 20.2 0 24s.9 7.4 2.5 10.7l7.8-6.1Z"
                />

                <path
                  fill="#34A853"
                  d="M24 48c6.3 0 11.6-2.1 15.4-5.8L32 36.5c-2.1 1.4-4.8 2.2-8 2.2-6.4 0-11.8-4.3-13.7-10.1l-7.8 6.1C6.5 42.6 14.6 48 24 48Z"
                />

              </svg>

              Continue with Google

            </button>

            <div className="auth-switch">

              {authMode === 'login'
                ? "Don't have an account?"
                : 'Already have an account?'}

              <button
                onClick={() => {

                  setAuthMode(
                    authMode === 'login'
                      ? 'signup'
                      : 'login'
                  )

                  setAuthError('')
                  setAuthSuccess('')

                }}
              >
                {authMode === 'login'
                  ? 'Sign Up'
                  : 'Sign In'}
              </button>

            </div>

          </div>

        </div>

      )}

    </div>
  )
}

export default App
