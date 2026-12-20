const STEPS = [
  {
    title: 'A donor lists surplus food',
    text: 'Quantity, expiry time and pickup location, in under a minute.',
  },
  {
    title: 'A verified NGO requests it',
    text: 'NGOs browse donations nearby. One request is approved.',
  },
  {
    title: 'A volunteer takes the pickup',
    text: 'Volunteers accept approved pickups close to them.',
  },
  {
    title: 'Food is delivered in time',
    text: 'Every step is tracked, so nothing is left to expire unnoticed.',
  },
]

const AUDIENCES = [
  {
    title: 'Donors',
    text: 'Restaurants, supermarkets and event organizers with food to spare.',
  },
  {
    title: 'NGOs',
    text: 'Organizations verified by an admin, who can request donations near them.',
  },
  {
    title: 'Volunteers',
    text: 'People who collect approved donations and deliver them to the NGO.',
  },
]

/** Plain information page: what FoodBridge is and how it works. */
export default function AboutPage() {
  return (
    <section className="about">
      <h1 className="page-title">About FoodBridge</h1>
      <p className="about-lead">
        Every day, good food is thrown away while people nearby go hungry. FoodBridge connects food
        donors with verified NGOs and volunteers, so surplus food is collected and delivered before
        it expires.
      </p>

      <h2>How it works</h2>
      <ol className="about-steps">
        {STEPS.map((step, index) => (
          <li key={step.title}>
            <span className="about-number" aria-hidden="true">
              {index + 1}
            </span>
            <div>
              <h3>{step.title}</h3>
              <p>{step.text}</p>
            </div>
          </li>
        ))}
      </ol>

      <h2>Who it is for</h2>
      <ul className="about-audience">
        {AUDIENCES.map((audience) => (
          <li key={audience.title}>
            <h3>{audience.title}</h3>
            <p>{audience.text}</p>
          </li>
        ))}
      </ul>
    </section>
  )
}
