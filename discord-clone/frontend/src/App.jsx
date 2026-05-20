import React from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import Login from "./pages/Login.jsx";
import Register from "./pages/Register.jsx";
import Chat from "./pages/Chat.jsx";
import "./App.css";

const hasToken = () => Boolean(localStorage.getItem("token"));

const ProtectedRoute = ({ children }) => {
  return hasToken() ? children : <Navigate to="/login" replace />;
};

const GuestRoute = ({ children }) => {
  return hasToken() ? <Navigate to="/chat" replace /> : children;
};

function App() {
  return (
    <Routes>
      <Route path="/" element={<Navigate to={hasToken() ? "/chat" : "/login"} replace />} />
      <Route
        path="/login"
        element={
          <GuestRoute>
            <Login />
          </GuestRoute>
        }
      />
      <Route
        path="/register"
        element={
          <GuestRoute>
            <Register />
          </GuestRoute>
        }
      />
      <Route
        path="/chat"
        element={
          <ProtectedRoute>
            <Chat />
          </ProtectedRoute>
        }
      />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

export default App;
