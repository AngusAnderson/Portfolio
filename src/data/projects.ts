import type { Project } from "../types/project";

export type { Project } from "../types/project";

const painting = (file: string): string =>
    `${import.meta.env.BASE_URL}assets/projects/${file}`;

/**
 * Gallery order follows this array. Each painting uses its own image; drop a
 * matching file into public/assets/projects/ when you have a real screenshot.
 */
export const PROJECTS: Project[] = [
    {
        id: "raycast-portfolio",
        title: "Raycast Portfolio",
        description:
            "Full raycast engine built in TypeScript, featuring elevation changes, jumping, and a 3D gallery to showcase my projects.",
        technologies: ["TypeScript", "HTML", "CSS"],
        image: painting("test.jpeg"),
        sourceUrl: "https://github.com/AngusAnderson/Portfolio"
    },
    {
        id: "fitness-map",
        title: "Group Fitness Map",
        description:
            "iOS app built using SwiftUI and MapKit, featuring a custom map view with annotations and overlays. Casual group fitness app. UofG year 4 project.",
        technologies: ["Swift", "SwiftUI", "MapKit"],
        image: painting("fitness-map.svg"),
        sourceUrl: "https://github.com/AngusAnderson/Placeholder"
    },
    {
        id: "survival-agent",
        title: "Offline Survival Agent",
        description:
            "Offline local survival agent running natively on iOS devices using Apple Foundation Models and Core ML.",
        technologies: ["Swift", "SwiftUI", "Core ML"],
        image: painting("survival-agent.svg"),
        sourceUrl: "https://github.com/AngusAnderson/Survival-Agent"
    },
    {
        id: "poly-weather",
        title: "Poly Weather",
        description:
            "Simple weather app built using SwiftUI and the Open-Meteo API for weather data.",
        technologies: ["Swift", "SwiftUI", "Observation framework"],
        image: painting("poly-weather.svg"),
        sourceUrl: "https://github.com/AngusAnderson/Poly-Weather"
    },
    {
        id: "simple-browser",
        title: "Simple Browser",
        description:
            "Local, private, and secure web browser built using SwiftUI and WebKit. Features a custom tab bar, bookmarks, and a privacy-focused design.",
        technologies: ["Swift", "SwiftUI", "WebKit"],
        image: painting("simple-browser.svg"),
        sourceUrl: "https://github.com/AngusAnderson/Simple-Browser"
    },
    {
        id: "music-app",
        title: "iOS Music App",
        description:
            "Music app built using SwiftUI and MusicKit, featuring a custom music player, playlists, and a library of songs. Users can organise their music via a folder structure.",
        technologies: ["Swift", "SwiftUI", "MusicKit"],
        image: painting("music-app.svg"),
        sourceUrl: "https://github.com/AngusAnderson/IOS-Music-App"
    }
];

export function getProjectById(
    id: Project["id"]
): Project | undefined {
    return PROJECTS.find((project) => project.id === id);
}
