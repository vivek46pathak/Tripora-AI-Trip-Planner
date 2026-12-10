
import 'dotenv/config'
import express from 'express'
import cors from 'cors'

const app = express()
const port = Number(process.env.PORT || 3001)

const GEMINI_MODEL = (process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite')
  .replace(/^models\//, '')

const GENERATION_TIMEOUT = 30000

app.use(cors({
  origin: process.env.CLIENT_ORIGIN || 'http://localhost:5173'
}))

app.use(express.json({ limit: '1mb' }))

console.log('Gemini API key loaded:', Boolean(process.env.GEMINI_API_KEY))
console.log('Configured Gemini model:', GEMINI_MODEL)

// --------------------------------------------------
// COMMON HELPERS
// --------------------------------------------------

async function readError(response) {
  const text = await response.text()

  try {
    const data = JSON.parse(text)
    return data?.error?.message || text
  } catch {
    return text
  }
}

function formatINR(amount) {
  return `₹${Math.round(amount).toLocaleString('en-IN')}`
}

function getDestinationPlan(destination) {
  const name = destination.trim()
  const value = name.toLowerCase()

  const plans = [
    {
      match: ['goa'],
      area: 'North Goa / Panaji',
      days: [
        {
          title: 'Beaches and coastal views',
          activities: [
            ['Calangute Beach', 'Enjoy the beach, coastal scenery and nearby cafés.', 'Morning', '2 hours', 'Beaches'],
            ['Fort Aguada', 'Explore the historic fort and enjoy views of the Arabian Sea.', 'Afternoon', '1.5 hours', 'History'],
            ['Candolim Beach', 'Relax by the coast and enjoy the evening atmosphere.', 'Evening', '2 hours', 'Nature']
          ]
        },
        {
          title: 'Old Goa and local culture',
          activities: [
            ['Basilica of Bom Jesus', 'Explore the historic church and its architecture.', 'Morning', '1 hour', 'History'],
            ['Fontainhas, Panaji', 'Walk through the colourful heritage streets.', 'Afternoon', '1.5 hours', 'Culture'],
            ['Anjuna Market area', 'Explore local shops and food options. Check market days before visiting.', 'Evening', '2 hours', 'Shopping']
          ]
        }
      ]
    },
    {
      match: ['mumbai', 'bombay'],
      area: 'South Mumbai / Fort',
      days: [
        {
          title: 'Mumbai heritage and waterfront',
          activities: [
            ['Gateway of India', 'Visit the famous waterfront landmark.', 'Morning', '1 hour', 'History'],
            ['Colaba Causeway', 'Explore local shopping and street food.', 'Afternoon', '2 hours', 'Shopping'],
            ['Marine Drive', 'Enjoy the seafront promenade and sunset views.', 'Evening', '1.5 hours', 'Nature']
          ]
        },
        {
          title: 'Culture and city life',
          activities: [
            ['Chhatrapati Shivaji Maharaj Vastu Sangrahalaya', 'Explore the museum and its collections.', 'Morning', '2 hours', 'Culture'],
            ['Kala Ghoda', 'Walk around the art and heritage district.', 'Afternoon', '1.5 hours', 'Culture'],
            ['Girgaon Chowpatty', 'Enjoy the beach atmosphere and local snacks.', 'Evening', '1.5 hours', 'Food']
          ]
        }
      ]
    },
    {
      match: ['jaipur'],
      area: 'Pink City',
      days: [
        {
          title: 'Royal Jaipur',
          activities: [
            ['Amber Fort', 'Explore the historic hilltop fort and its courtyards.', 'Morning', '2 hours', 'History'],
            ['Jal Mahal viewpoint', 'Stop for views of the palace in the lake.', 'Afternoon', '45 minutes', 'Nature'],
            ['Hawa Mahal', 'See the famous palace façade and surrounding old city.', 'Evening', '1 hour', 'Culture']
          ]
        },
        {
          title: 'Palaces and local markets',
          activities: [
            ['City Palace', 'Explore royal courtyards and museum spaces.', 'Morning', '2 hours', 'History'],
            ['Jantar Mantar', 'Discover the historic astronomical instruments.', 'Afternoon', '1 hour', 'Culture'],
            ['Johari Bazaar', 'Browse traditional markets and local food.', 'Evening', '2 hours', 'Shopping']
          ]
        }
      ]
    },
    {
      match: ['delhi', 'new delhi'],
      area: 'Central Delhi',
      days: [
        {
          title: 'Old Delhi heritage',
          activities: [
            ['Red Fort', 'Explore the historic Mughal fort complex.', 'Morning', '2 hours', 'History'],
            ['Jama Masjid area', 'Explore the historic neighbourhood and architecture.', 'Afternoon', '1.5 hours', 'Culture'],
            ['Chandni Chowk', 'Discover traditional markets and local food.', 'Evening', '2 hours', 'Food']
          ]
        },
        {
          title: 'New Delhi landmarks',
          activities: [
            ['Humayun’s Tomb', 'Visit the historic garden tomb complex.', 'Morning', '1.5 hours', 'History'],
            ['Qutub Minar', 'Explore the historic monument complex.', 'Afternoon', '1.5 hours', 'Culture'],
            ['India Gate', 'Enjoy the evening surroundings and open spaces.', 'Evening', '1 hour', 'Nature']
          ]
        }
      ]
    },
    {
      match: ['manali'],
      area: 'Manali town',
      days: [
        {
          title: 'Manali town and culture',
          activities: [
            ['Hadimba Devi Temple', 'Visit the traditional wooden temple surrounded by cedar forest.', 'Morning', '1 hour', 'Culture'],
            ['Old Manali', 'Explore cafés, small shops and village lanes.', 'Afternoon', '2 hours', 'Food'],
            ['Mall Road', 'Browse local shops and enjoy the town atmosphere.', 'Evening', '1.5 hours', 'Shopping']
          ]
        },
        {
          title: 'Mountain scenery',
          activities: [
            ['Vashisht Village', 'Explore the village and its mountain surroundings.', 'Morning', '1.5 hours', 'Culture'],
            ['Solang Valley', 'Enjoy mountain scenery and check locally available activities.', 'Afternoon', '2 hours', 'Adventure'],
            ['Manali riverside', 'Relax near the river in a suitable public area.', 'Evening', '1 hour', 'Nature']
          ]
        }
      ]
    },
    {
      match: ['udaipur'],
      area: 'Udaipur old city',
      days: [
        {
          title: 'Lakes and royal heritage',
          activities: [
            ['City Palace', 'Explore the palace complex and its historic architecture.', 'Morning', '2 hours', 'History'],
            ['Jagdish Temple', 'Visit the historic temple near the old city.', 'Afternoon', '45 minutes', 'Culture'],
            ['Lake Pichola waterfront', 'Enjoy the lake views and evening atmosphere.', 'Evening', '1.5 hours', 'Nature']
          ]
        },
        {
          title: 'Udaipur local experiences',
          activities: [
            ['Saheliyon Ki Bari', 'Explore the historic garden and fountains.', 'Morning', '1 hour', 'Nature'],
            ['Bagore Ki Haveli', 'Discover local heritage and traditional architecture.', 'Afternoon', '1.5 hours', 'Culture'],
            ['Hathi Pol market', 'Browse local crafts and shopping streets.', 'Evening', '1.5 hours', 'Shopping']
          ]
        }
      ]
    },
    {
      match: ['kerala', 'kochi', 'cochin'],
      area: 'Fort Kochi / Ernakulam',
      days: [
        {
          title: 'Kerala heritage and waterfront',
          activities: [
            ['Fort Kochi', 'Explore heritage streets and colonial-era architecture.', 'Morning', '1.5 hours', 'History'],
            ['Chinese Fishing Nets', 'See the famous waterfront fishing structures.', 'Afternoon', '1 hour', 'Culture'],
            ['Mattancherry', 'Explore the historic neighbourhood and local shops.', 'Evening', '1.5 hours', 'Shopping']
          ]
        },
        {
          title: 'Local culture and nature',
          activities: [
            ['Mattancherry Palace', 'Explore the historic palace and its exhibits.', 'Morning', '1 hour', 'History'],
            ['Jew Town', 'Walk through the heritage streets and shops.', 'Afternoon', '1.5 hours', 'Culture'],
            ['Marine Drive, Kochi', 'Enjoy the waterfront promenade.', 'Evening', '1 hour', 'Nature']
          ]
        }
      ]
    }
  ]

  const selected = plans.find(plan =>
    plan.match.some(keyword => value.includes(keyword))
  )

  if (selected) return selected

  return {
    area: `Central ${name}`,
    days: [
      {
        title: `Explore ${name}`,
        activities: [
          [`${name} city centre`, 'Explore the main public areas and get familiar with the destination.', 'Morning', '1.5 hours', 'Culture'],
          [`Local heritage attraction in ${name}`, 'Visit a well-known local monument or museum. Verify the attraction and entry details locally.', 'Afternoon', '1.5 hours', 'History'],
          [`Local market in ${name}`, 'Explore local shopping streets and regional food options.', 'Evening', '1.5 hours', 'Food']
        ]
      },
      {
        title: `Nature and local experiences in ${name}`,
        activities: [
          [`Popular viewpoint or garden in ${name}`, 'Visit a locally recommended public green space or viewpoint. Verify the location before travelling.', 'Morning', '1.5 hours', 'Nature'],
          [`Local cultural attraction in ${name}`, 'Discover local traditions, architecture or a museum.', 'Afternoon', '1.5 hours', 'Culture'],
          [`Popular food area in ${name}`, 'Try regional dishes at a well-reviewed local food area.', 'Evening', '1.5 hours', 'Food']
        ]
      }
    ]
  }
}

// --------------------------------------------------
// FALLBACK TRIP GENERATOR
// --------------------------------------------------

function generateFallbackTrip(details) {
  const {
    destination,
    days,
    travelers,
    budget,
    travelStyle,
    interests,
    startDate,
    transport
  } = details

  const plan = getDestinationPlan(destination)
  const tripDays = Number(days)
  const people = Number(travelers)
  const totalBudget = Number(budget)

  const categories = ['Stay', 'Food', 'Local transport', 'Activities', 'Buffer']
  const percentages = [0.35, 0.25, 0.15, 0.15, 0.10]

  const budgetBreakdown = categories.map((category, index) => ({
    category,
    amount: formatINR(totalBudget * percentages[index])
  }))

  const itinerary = Array.from({ length: tripDays }, (_, index) => {
    const dayPlan = plan.days[index % plan.days.length]

    return {
      day: index + 1,
      title: dayPlan.title,
      activities: dayPlan.activities.map(activity => ({
        name: activity[0],
        description: activity[1],
        bestTime: activity[2],
        duration: activity[3],
        estimatedCost: 'Check current local prices',
        category: activity[4]
      }))
    }
  })

  const estimatedNightlyStay = totalBudget * 0.35 / Math.max(tripDays, 1)

  return {
    summary:
      `Standard fallback travel plan for ${destination}, designed for ${people} traveler(s) over ${tripDays} day(s). ` +
      `This plan was generated because the AI service was temporarily unavailable. ` +
      `Activities are suggestions, not live-verified bookings or opening hours.`,

    totalEstimatedCost: `${formatINR(totalBudget)} planned budget for ${people} traveler(s)`,

    budgetBreakdown,

    itinerary,

    stays: [
      {
        name: 'Budget accommodation',
        area: plan.area,
        estimatedPrice: `${formatINR(estimatedNightlyStay)} per night (estimated allocation)`,
        description: 'Look for a well-reviewed budget hotel or guesthouse near the main sightseeing area. Verify prices and availability before booking.',
        rating: 'Not verified'
      },
      {
        name: 'Comfort accommodation',
        area: plan.area,
        estimatedPrice: `${formatINR(estimatedNightlyStay * 1.25)} per night (estimated allocation)`,
        description: 'Consider a centrally located hotel with suitable transport access. Verify prices and availability before booking.',
        rating: 'Not verified'
      }
    ],

    localTips: [
      `Check current opening hours, entry fees and local conditions in ${destination} before visiting.`,
      'Keep some of your budget aside for unexpected expenses.',
      'Use trusted local transport providers and confirm fares before starting a journey.',
      'Carry identification and keep important booking details accessible.',
      `Your selected travel style is ${travelStyle || 'Balanced'}. Adjust activities to suit your preferences.`
    ],

    generationSource: 'fallback',
    plannedStartDate: startDate || 'Not specified',
    preferredTransport: transport || 'Flexible',
    selectedInterests: Array.isArray(interests) ? interests : []
  }
}

// --------------------------------------------------
// HEALTH CHECK
// --------------------------------------------------

app.get('/api/health', (_req, res) => {
  res.json({
    status: 'ok',
    service: 'Tripora AI API',
    model: GEMINI_MODEL,
    fallbackEnabled: true
  })
})

// --------------------------------------------------
// GEMINI MODEL DIAGNOSTICS
// --------------------------------------------------

app.get('/api/diagnostics/models', async (_req, res) => {
  const apiKey = process.env.GEMINI_API_KEY

  if (!apiKey) {
    return res.status(503).json({
      error: 'Gemini API key is missing.',
      fallbackEnabled: true
    })
  }

  try {
    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKey)}`,
      { signal: AbortSignal.timeout(15000) }
    )

    if (!response.ok) {
      const details = await readError(response)

      return res.status(response.status).json({
        error: 'Unable to retrieve Gemini models.',
        details
      })
    }

    const data = await response.json()

    const models = (data.models || [])
      .filter(model =>
        model.supportedGenerationMethods?.includes('generateContent')
      )
      .map(model => ({
        name: model.name,
        displayName: model.displayName
      }))

    return res.json({
      status: 'ok',
      configuredModel: GEMINI_MODEL,
      configuredModelListed: models.some(
        model => model.name === `models/${GEMINI_MODEL}`
      ),
      availableGenerationModels: models
    })
  } catch (error) {
    console.error('Gemini model diagnostic error:', error)

    return res.status(500).json({
      error: 'Could not check Gemini models.',
      details: error.message
    })
  }
})

// --------------------------------------------------
// GENERATE TRIP
// --------------------------------------------------

app.post('/api/trips/generate', async (req, res) => {
  const {
    destination,
    days,
    travelers,
    budget,
    travelStyle,
    interests = [],
    startDate,
    transport
  } = req.body || {}

  const tripDays = Number(days)
  const tripBudget = Number(budget)
  const numberOfTravelers = Number(travelers || 1)

  if (
    typeof destination !== 'string' ||
    !destination.trim() ||
    !Number.isInteger(tripDays) ||
    tripDays < 1 ||
    tripDays > 14 ||
    !Number.isFinite(tripBudget) ||
    tripBudget < 1000 ||
    !Number.isInteger(numberOfTravelers) ||
    numberOfTravelers < 1 ||
    numberOfTravelers > 20
  ) {
    return res.status(400).json({
      error: 'Please provide a destination, 1–14 days, 1–20 travelers and a valid INR budget of at least ₹1,000.'
    })
  }

  const details = {
    destination: destination.trim(),
    days: tripDays,
    travelers: numberOfTravelers,
    budget: tripBudget,
    travelStyle: travelStyle || 'Balanced',
    interests,
    startDate,
    transport
  }

  const apiKey = process.env.GEMINI_API_KEY

  // If there is no key, use fallback immediately.
  if (!apiKey || apiKey.includes('PASTE_YOUR')) {
    console.warn('Gemini key missing. Using fallback itinerary.')

    return res.json({
      trip: generateFallbackTrip(details)
    })
  }

  const interestsText = Array.isArray(interests)
    ? interests.join(', ')
    : String(interests)

  const prompt = `
You are Tripora, an expert Indian travel planner.

Create a practical itinerary in valid JSON only.

Destination: ${details.destination}
Duration: ${tripDays} days
Travelers: ${numberOfTravelers}
Total budget: INR ${tripBudget}
Travel style: ${details.travelStyle}
Interests: ${interestsText}
Start date: ${startDate || 'Not specified'}
Transport: ${transport || 'Flexible'}

Rules:
- Return exactly ${tripDays} itinerary days.
- Include 2-3 activities per day.
- Use INR for all costs.
- Keep descriptions concise.
- All prices are estimates, not live availability.
- Include 2 accommodation suggestions.
- Include 3-5 practical local tips.
- Do not invent opening hours or hotel ratings.
- Keep the budget breakdown consistent with the total budget.
- Return JSON only, without Markdown.

Required structure:
{
  "summary": "Short trip summary",
  "totalEstimatedCost": "INR amount or range",
  "budgetBreakdown": [
    {"category": "Stay", "amount": "INR amount"},
    {"category": "Food", "amount": "INR amount"},
    {"category": "Local transport", "amount": "INR amount"},
    {"category": "Activities", "amount": "INR amount"},
    {"category": "Buffer", "amount": "INR amount"}
  ],
  "itinerary": [
    {
      "day": 1,
      "title": "Day theme",
      "activities": [
        {
          "name": "Place or activity",
          "description": "Useful explanation",
          "bestTime": "Morning / Afternoon / Evening",
          "duration": "Approximate duration",
          "estimatedCost": "Approximate cost",
          "category": "Culture / Food / Nature"
        }
      ]
    }
  ],
  "stays": [
    {
      "name": "Accommodation type",
      "area": "Neighbourhood",
      "estimatedPrice": "Approximate INR per night",
      "description": "Why this area fits",
      "rating": "Not verified"
    }
  ],
  "localTips": ["Practical travel tip"]
}
`

  const controller = new AbortController()
  let timedOut = false
  let clientDisconnected = false

  const timeoutId = setTimeout(() => {
    timedOut = true
    controller.abort()
  }, GENERATION_TIMEOUT)

  const onClose = () => {
    if (!res.writableEnded) {
      clientDisconnected = true
      controller.abort()
    }
  }

  res.on('close', onClose)

  const startedAt = Date.now()

  try {
    console.log('--------------------------------')
    console.log('Starting Tripora trip generation')
    console.log('Destination:', details.destination)
    console.log('Duration:', tripDays, 'days')
    console.log('Model:', GEMINI_MODEL)

    const url =
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(GEMINI_MODEL)}:generateContent?key=${encodeURIComponent(apiKey)}`

    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      signal: controller.signal,
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: {
          responseMimeType: 'application/json',
          temperature: 0.4,
          maxOutputTokens: 6000
        }
      })
    })

    console.log(
      'Gemini response received in:',
      ((Date.now() - startedAt) / 1000).toFixed(1),
      'seconds'
    )

    if (!response.ok) {
      const detailsMessage = await readError(response)

      console.error('Gemini API error:', response.status, detailsMessage)

      // Use fallback for temporary service, quota and model errors.
      if (
        [404, 429, 500, 502, 503, 504].includes(response.status)
      ) {
        console.warn('Gemini unavailable. Generating fallback itinerary.')

        return res.json({
          trip: generateFallbackTrip(details)
        })
      }

      if ([400, 401, 403].includes(response.status)) {
        console.warn('Gemini request or access problem. Using fallback.')

        return res.json({
          trip: generateFallbackTrip(details)
        })
      }

      return res.json({
        trip: generateFallbackTrip(details)
      })
    }

    const data = await response.json()

    const raw = data.candidates?.[0]?.content?.parts
      ?.map(part => part.text || '')
      .join('')
      .trim()

    if (!raw) {
      console.warn('Gemini returned an empty response. Using fallback.')

      return res.json({
        trip: generateFallbackTrip(details)
      })
    }

    const cleaned = raw
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/, '')

    let trip

    try {
      trip = JSON.parse(cleaned)
    } catch (error) {
      console.error('Gemini JSON parsing error:', error.message)

      return res.json({
        trip: generateFallbackTrip(details)
      })
    }

    if (
      !trip ||
      typeof trip.summary !== 'string' ||
      !trip.summary ||
      !Array.isArray(trip.itinerary) ||
      trip.itinerary.length !== tripDays ||
      !Array.isArray(trip.budgetBreakdown) ||
      !Array.isArray(trip.stays) ||
      !Array.isArray(trip.localTips)
    ) {
      console.warn('Gemini returned an incomplete trip. Using fallback.')

      return res.json({
        trip: generateFallbackTrip(details)
      })
    }

    trip.generationSource = 'gemini'

    console.log(
      'Gemini trip generated successfully in',
      ((Date.now() - startedAt) / 1000).toFixed(1),
      'seconds'
    )

    return res.json({ trip })

  } catch (error) {
    if (clientDisconnected) {
      console.log('Client disconnected. Generation stopped.')
      return
    }

    console.error('Gemini generation error:', error.message)

    if (timedOut || error.name === 'AbortError') {
      console.warn('Gemini timed out. Using fallback itinerary.')
    } else {
      console.warn('Gemini connection failed. Using fallback itinerary.')
    }

    if (!res.headersSent && !res.destroyed) {
      return res.json({
        trip: generateFallbackTrip(details)
      })
    }
  } finally {
    clearTimeout(timeoutId)
    res.off('close', onClose)
  }
})

// --------------------------------------------------
// UNKNOWN ROUTES
// --------------------------------------------------

app.use((_req, res) => {
  res.status(404).json({
    error: 'API route not found.'
  })
})

// --------------------------------------------------
// START SERVER
// --------------------------------------------------

app.listen(port, () => {
  console.log(`Tripora API running at http://localhost:${port}`)
  console.log('Automatic fallback itinerary: enabled')
})
