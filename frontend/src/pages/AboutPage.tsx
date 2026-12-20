import { lazy, Suspense, type ReactNode } from 'react'
import { Link } from 'react-router'
import { useAuth } from '../lib/authContext.ts'

// Loaded only when this page opens, so the 3D library stays out of the rest of the app.
const FoodBoxScene = lazy(() => import('../components/FoodBoxScene.tsx'))

/** Small outline icons, all drawn the same way. */
const ICONS = {
  gift: (
    <>
      <rect x="3" y="8" width="18" height="4" rx="1" />
      <path d="M12 8v13M5 12v8a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-8" />
      <path d="M7.5 8a2.5 2.5 0 1 1 0-5C10 3 12 8 12 8s2-5 4.5-5a2.5 2.5 0 1 1 0 5" />
    </>
  ),
  building: (
    <>
      <path d="M4 21V5a1 1 0 0 1 1-1h8a1 1 0 0 1 1 1v16M14 10h5a1 1 0 0 1 1 1v10M2 21h20" />
      <path d="M8 8h2M8 12h2M8 16h2" />
    </>
  ),
  truck: (
    <>
      <path d="M2 6h11v11H2zM13 10h4l3 3v4h-7" />
      <circle cx="6.5" cy="18" r="2" />
      <circle cx="16.5" cy="18" r="2" />
    </>
  ),
  check: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="m8 12.5 2.8 2.8L16 9.8" />
    </>
  ),
  shield: (
    <>
      <path d="M12 3 5 6v5c0 4.4 2.9 8.3 7 10 4.1-1.7 7-5.6 7-10V6z" />
      <path d="m9 12 2.2 2.2L15 10.4" />
    </>
  ),
  pin: (
    <>
      <path d="M12 21s7-6.2 7-11.5A7 7 0 0 0 5 9.5C5 14.8 12 21 12 21z" />
      <circle cx="12" cy="9.5" r="2.5" />
    </>
  ),
  clock: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </>
  ),
  bell: (
    <>
      <path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z" />
      <path d="M10 21h4" />
    </>
  ),
} satisfies Record<string, ReactNode>

function Icon({ name }: { name: keyof typeof ICONS }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width="26"
      height="26"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {ICONS[name]}
    </svg>
  )
}

const STEPS = [
  {
    icon: 'gift',
    title: 'A donor lists surplus food',
    text: 'Quantity, expiry time and the pickup spot, in under a minute.',
  },
  {
    icon: 'building',
    title: 'A verified NGO asks for it',
    text: 'NGOs browse food near them. The donor approves one request.',
  },
  {
    icon: 'truck',
    title: 'A volunteer takes the pickup',
    text: 'The nearest free volunteer is offered the job and gets the route to follow.',
  },
  {
    icon: 'check',
    title: 'It arrives, and everyone can see',
    text: 'Donor and NGO follow the food on a map until it reaches the NGO.',
  },
] as const

const AUDIENCES = [
  {
    icon: 'gift',
    title: 'Donors',
    text: 'Restaurants, shops, caterers and event teams with food to spare.',
    points: [
      'List food in under a minute',
      'Choose which NGO receives it',
      'Follow it until it is delivered',
    ],
  },
  {
    icon: 'building',
    title: 'NGOs',
    text: 'Organizations an admin has checked before they can ask for food.',
    points: [
      'See donations close to you',
      'Ask for what you can use',
      'Watch the volunteer on the way',
    ],
  },
  {
    icon: 'truck',
    title: 'Volunteers',
    text: 'People on foot, bike or wheels who carry the food between the two.',
    points: [
      'Switch on when you are free',
      'Accept a pickup near you',
      'Get the route to pickup and drop-off',
    ],
  },
] as const

const PROMISES = [
  {
    icon: 'shield',
    title: 'Checked before they join',
    text: 'An admin approves every NGO and volunteer before they take part.',
  },
  {
    icon: 'pin',
    title: 'Nearest help first',
    text: 'Pickups go to the closest volunteer who is free right now.',
  },
  {
    icon: 'clock',
    title: 'Built for short shelf lives',
    text: 'Every donation has an expiry time, and food past it is never offered.',
  },
  {
    icon: 'bell',
    title: 'Nobody left guessing',
    text: 'You are told at each step, and everything finished stays in your history.',
  },
] as const

/** What FoodBridge is, how it works and who it is for. */
export default function AboutPage() {
  const { user } = useAuth()

  return (
    <section className="about">
      <div className="about-hero">
        <div className="about-hero-text">
          <p className="about-eyebrow">About FoodBridge</p>
          <h1>Good food belongs on a plate, not in a bin.</h1>
          <p className="about-lead">
            Every day, good food is thrown away while people nearby go hungry. FoodBridge connects
            food donors with verified NGOs and volunteers, so surplus food is collected and
            delivered before it expires.
          </p>
          {!user && (
            <div className="about-actions">
              <Link to="/signup" className="button primary">
                Get started
              </Link>
              <Link to="/login" className="button">
                Log in
              </Link>
            </div>
          )}
        </div>
        <Suspense fallback={<div className="food-scene-canvas" aria-hidden="true" />}>
          <FoodBoxScene />
        </Suspense>
      </div>

      <h2>How it works</h2>
      <ol className="about-steps">
        {STEPS.map((step, index) => (
          <li key={step.title}>
            <span className="about-icon">
              <Icon name={step.icon} />
              <span className="about-number" aria-hidden="true">
                {index + 1}
              </span>
            </span>
            <h3>{step.title}</h3>
            <p>{step.text}</p>
          </li>
        ))}
      </ol>

      <h2>Who it is for</h2>
      <ul className="about-audience">
        {AUDIENCES.map((audience) => (
          <li key={audience.title}>
            <span className="about-icon soft">
              <Icon name={audience.icon} />
            </span>
            <h3>{audience.title}</h3>
            <p>{audience.text}</p>
            <ul className="about-points">
              {audience.points.map((point) => (
                <li key={point}>{point}</li>
              ))}
            </ul>
          </li>
        ))}
      </ul>

      <h2>Why you can trust it</h2>
      <ul className="about-promises">
        {PROMISES.map((promise) => (
          <li key={promise.title}>
            <span className="about-icon soft">
              <Icon name={promise.icon} />
            </span>
            <div>
              <h3>{promise.title}</h3>
              <p>{promise.text}</p>
            </div>
          </li>
        ))}
      </ul>

      {!user && (
        <div className="about-cta">
          <h2>Food to share, or time to give?</h2>
          <p>Join as a donor, an NGO or a volunteer. It takes a minute to sign up.</p>
          <Link to="/signup" className="button primary">
            Create an account
          </Link>
        </div>
      )}
    </section>
  )
}
