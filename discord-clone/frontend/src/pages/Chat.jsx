import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import api from "../api";
import socket, { connectSocket } from "../socket";

const peerConfig = {
  iceServers: [{ urls: "stun:stun.l.google.com:19302" }]
};

function Chat() {
  const navigate = useNavigate();
  const messagesEndRef = useRef(null);
  const localStreamRef = useRef(null);
  const peerConnectionsRef = useRef({});
  const pendingIceCandidatesRef = useRef({});
  const [user, setUser] = useState(null);
  const [channels, setChannels] = useState([]);
  const [selectedChannel, setSelectedChannel] = useState(null);
  const [messages, setMessages] = useState([]);
  const [messageText, setMessageText] = useState("");
  const [newChannelName, setNewChannelName] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [isMessagesLoading, setIsMessagesLoading] = useState(false);
  const [error, setError] = useState("");
  const [callStatus, setCallStatus] = useState("idle");
  const [callError, setCallError] = useState("");
  const [callParticipants, setCallParticipants] = useState([]);
  const [remoteStreams, setRemoteStreams] = useState([]);

  const selectedChannelName = useMemo(() => {
    return selectedChannel ? `# ${selectedChannel.name}` : "Select a channel";
  }, [selectedChannel]);

  const closePeerConnection = useCallback((socketId) => {
    const peerConnection = peerConnectionsRef.current[socketId];

    if (peerConnection) {
      peerConnection.close();
      delete peerConnectionsRef.current[socketId];
    }

    delete pendingIceCandidatesRef.current[socketId];
    setRemoteStreams((currentStreams) =>
      currentStreams.filter((remoteStream) => remoteStream.socketId !== socketId)
    );
    setCallParticipants((currentParticipants) =>
      currentParticipants.filter((participant) => participant.socketId !== socketId)
    );
  }, []);

  const endCall = useCallback((notifyServer = true, clearCurrentError = true) => {
    if (notifyServer) {
      socket.emit("leave_call");
    }

    Object.values(peerConnectionsRef.current).forEach((peerConnection) => {
      peerConnection.close();
    });

    peerConnectionsRef.current = {};
    pendingIceCandidatesRef.current = {};

    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((track) => track.stop());
      localStreamRef.current = null;
    }

    setRemoteStreams([]);
    setCallParticipants([]);
    setCallStatus("idle");

    if (clearCurrentError) {
      setCallError("");
    }
  }, []);

  const logout = () => {
    endCall();
    localStorage.removeItem("token");
    localStorage.removeItem("user");
    socket.disconnect();
    navigate("/login");
  };

  const addPendingIceCandidates = useCallback(async (socketId, peerConnection) => {
    const pendingCandidates = pendingIceCandidatesRef.current[socketId] || [];

    for (const candidate of pendingCandidates) {
      await peerConnection.addIceCandidate(new RTCIceCandidate(candidate));
    }

    delete pendingIceCandidatesRef.current[socketId];
  }, []);

  const createPeerConnection = useCallback(
    async (participant, shouldCreateOffer) => {
      if (!selectedChannel || !localStreamRef.current) {
        return null;
      }

      const existingConnection = peerConnectionsRef.current[participant.socketId];

      if (existingConnection) {
        return existingConnection;
      }

      const peerConnection = new RTCPeerConnection(peerConfig);
      peerConnectionsRef.current[participant.socketId] = peerConnection;

      localStreamRef.current.getTracks().forEach((track) => {
        peerConnection.addTrack(track, localStreamRef.current);
      });

      peerConnection.onicecandidate = (event) => {
        if (event.candidate) {
          socket.emit("call_signal", {
            to: participant.socketId,
            channelId: selectedChannel._id,
            signal: {
              type: "ice-candidate",
              candidate: event.candidate
            }
          });
        }
      };

      peerConnection.ontrack = (event) => {
        const [remoteStream] = event.streams;

        if (!remoteStream) {
          return;
        }

        setRemoteStreams((currentStreams) => {
          const streamExists = currentStreams.some(
            (streamItem) => streamItem.socketId === participant.socketId
          );

          if (streamExists) {
            return currentStreams.map((streamItem) =>
              streamItem.socketId === participant.socketId
                ? {
                    ...streamItem,
                    stream: remoteStream,
                    username: participant.username || streamItem.username
                  }
                : streamItem
            );
          }

          return [
            ...currentStreams,
            {
              socketId: participant.socketId,
              username: participant.username || "User",
              stream: remoteStream
            }
          ];
        });
      };

      if (shouldCreateOffer) {
        const offer = await peerConnection.createOffer();
        await peerConnection.setLocalDescription(offer);

        socket.emit("call_signal", {
          to: participant.socketId,
          channelId: selectedChannel._id,
          signal: {
            type: "offer",
            description: peerConnection.localDescription
          }
        });
      }

      return peerConnection;
    },
    [selectedChannel]
  );

  const joinCall = async () => {
    if (!selectedChannel || callStatus !== "idle") {
      return;
    }

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setCallError("Your browser does not support microphone calls.");
      return;
    }

    try {
      setCallError("");
      setCallStatus("joining");
      connectSocket();

      const stream = await navigator.mediaDevices.getUserMedia({
        audio: true,
        video: false
      });

      localStreamRef.current = stream;
      socket.emit("join_call", selectedChannel._id);
    } catch (error) {
      setCallStatus("idle");
      setCallError("Could not access your microphone. Allow microphone permission and try again.");
    }
  };

  const handleSelectChannel = (channel) => {
    if (callStatus !== "idle") {
      endCall();
    }

    setSelectedChannel(channel);
  };

  useEffect(() => {
    let isMounted = true;

    const loadInitialData = async () => {
      try {
        connectSocket();

        const [meResponse, channelsResponse] = await Promise.all([
          api.get("/auth/me"),
          api.get("/channels")
        ]);

        if (!isMounted) {
          return;
        }

        setUser(meResponse.data.user);
        setChannels(channelsResponse.data);
        setSelectedChannel(channelsResponse.data[0] || null);
      } catch (error) {
        logout();
      } finally {
        if (isMounted) {
          setIsLoading(false);
        }
      }
    };

    loadInitialData();

    return () => {
      isMounted = false;
    };
  }, []);

  useEffect(() => {
    if (!selectedChannel) {
      return;
    }

    let isMounted = true;

    const loadMessages = async () => {
      setIsMessagesLoading(true);
      setError("");

      try {
        const response = await api.get(`/messages/${selectedChannel._id}`);

        if (isMounted) {
          setMessages(response.data);
        }
      } catch (error) {
        if (isMounted) {
          setError("Could not load messages for this channel.");
        }
      } finally {
        if (isMounted) {
          setIsMessagesLoading(false);
        }
      }
    };

    connectSocket();
    socket.emit("join_channel", selectedChannel._id);
    loadMessages();

    const handleReceiveMessage = (message) => {
      if (message.channelId === selectedChannel._id) {
        setMessages((currentMessages) => [...currentMessages, message]);
      }
    };

    const handleMessageError = (payload) => {
      setError(payload.message || "Message could not be sent.");
    };

    socket.on("receive_message", handleReceiveMessage);
    socket.on("message_error", handleMessageError);

    return () => {
      isMounted = false;
      socket.off("receive_message", handleReceiveMessage);
      socket.off("message_error", handleMessageError);
    };
  }, [selectedChannel]);

  useEffect(() => {
    const handleCallJoined = async ({ channelId, participants }) => {
      if (!selectedChannel || channelId !== selectedChannel._id) {
        return;
      }

      setCallStatus("connected");
      setCallParticipants(participants);

      for (const participant of participants) {
        await createPeerConnection(participant, true);
      }
    };

    const handleCallUserJoined = ({ channelId, participant }) => {
      if (!selectedChannel || channelId !== selectedChannel._id) {
        return;
      }

      setCallParticipants((currentParticipants) => {
        const participantExists = currentParticipants.some(
          (currentParticipant) => currentParticipant.socketId === participant.socketId
        );

        return participantExists ? currentParticipants : [...currentParticipants, participant];
      });
    };

    const handleCallSignal = async ({ from, channelId, signal, username }) => {
      try {
        if (!selectedChannel || channelId !== selectedChannel._id || !localStreamRef.current) {
          return;
        }

        let peerConnection = peerConnectionsRef.current[from];

        if (!peerConnection) {
          peerConnection = await createPeerConnection(
            {
              socketId: from,
              username
            },
            false
          );
        }

        if (!peerConnection) {
          return;
        }

        if (signal.type === "offer") {
          await peerConnection.setRemoteDescription(new RTCSessionDescription(signal.description));
          await addPendingIceCandidates(from, peerConnection);

          const answer = await peerConnection.createAnswer();
          await peerConnection.setLocalDescription(answer);

          socket.emit("call_signal", {
            to: from,
            channelId: selectedChannel._id,
            signal: {
              type: "answer",
              description: peerConnection.localDescription
            }
          });
        }

        if (signal.type === "answer") {
          await peerConnection.setRemoteDescription(new RTCSessionDescription(signal.description));
          await addPendingIceCandidates(from, peerConnection);
        }

        if (signal.type === "ice-candidate") {
          if (peerConnection.remoteDescription) {
            await peerConnection.addIceCandidate(new RTCIceCandidate(signal.candidate));
          } else {
            pendingIceCandidatesRef.current[from] = [
              ...(pendingIceCandidatesRef.current[from] || []),
              signal.candidate
            ];
          }
        }
      } catch (error) {
        setCallError("There was a problem connecting the call.");
      }
    };

    const handleCallUserLeft = ({ channelId, socketId }) => {
      if (!selectedChannel || channelId !== selectedChannel._id) {
        return;
      }

      closePeerConnection(socketId);
    };

    const handleCallError = (payload) => {
      endCall(false, false);
      setCallError(payload.message || "Could not join call.");
    };

    socket.on("call_joined", handleCallJoined);
    socket.on("call_user_joined", handleCallUserJoined);
    socket.on("call_signal", handleCallSignal);
    socket.on("call_user_left", handleCallUserLeft);
    socket.on("call_error", handleCallError);

    return () => {
      socket.off("call_joined", handleCallJoined);
      socket.off("call_user_joined", handleCallUserJoined);
      socket.off("call_signal", handleCallSignal);
      socket.off("call_user_left", handleCallUserLeft);
      socket.off("call_error", handleCallError);
    };
  }, [
    addPendingIceCandidates,
    closePeerConnection,
    createPeerConnection,
    endCall,
    selectedChannel
  ]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  useEffect(() => {
    return () => {
      endCall();
    };
  }, [endCall]);

  const handleSendMessage = (event) => {
    event.preventDefault();

    if (!messageText.trim() || !selectedChannel) {
      return;
    }

    connectSocket();
    socket.emit("send_message", {
      content: messageText,
      channelId: selectedChannel._id
    });
    setMessageText("");
  };

  const handleCreateChannel = async (event) => {
    event.preventDefault();

    if (!newChannelName.trim()) {
      return;
    }

    try {
      const response = await api.post("/channels", {
        name: newChannelName
      });

      setChannels((currentChannels) => [...currentChannels, response.data]);
      handleSelectChannel(response.data);
      setNewChannelName("");
    } catch (error) {
      setError(error.response?.data?.message || "Could not create channel.");
    }
  };

  const formatMessageTime = (date) => {
    return new Date(date).toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit"
    });
  };

  if (isLoading) {
    return (
      <main className="loading-page">
        <p>Loading chat...</p>
      </main>
    );
  }

  return (
    <main className="chat-layout">
      <aside className="server-sidebar" aria-label="Server navigation">
        <div className="server-icon">D</div>
      </aside>

      <aside className="channel-sidebar">
        <div className="sidebar-header">
          <div>
            <p className="eyebrow">Workspace</p>
            <h1>Discord Clone</h1>
          </div>
        </div>

        <div className="channel-section-title">Channels</div>

        <div className="channel-list">
          {channels.map((channel) => (
            <button
              key={channel._id}
              type="button"
              className={`channel-button ${selectedChannel?._id === channel._id ? "active" : ""}`}
              onClick={() => handleSelectChannel(channel)}
            >
              <span>#</span>
              {channel.name}
            </button>
          ))}
        </div>

        <form className="new-channel-form" onSubmit={handleCreateChannel}>
          <input
            type="text"
            value={newChannelName}
            onChange={(event) => setNewChannelName(event.target.value)}
            placeholder="new-channel"
            aria-label="New channel name"
          />
          <button type="submit">+</button>
        </form>

        <div className="user-panel">
          <div>
            <p className="username">{user?.username}</p>
            <p className="user-status">Online</p>
          </div>
          <button type="button" className="logout-button" onClick={logout}>
            Logout
          </button>
        </div>
      </aside>

      <section className="chat-panel">
        <header className="chat-header">
          <div>
            <h2>{selectedChannelName}</h2>
            <p>{selectedChannel?.description || "Live channel messages"}</p>
          </div>

          <div className="chat-header-actions">
            {callStatus === "idle" ? (
              <button
                type="button"
                className="call-button"
                onClick={joinCall}
                disabled={!selectedChannel}
              >
                Join call
              </button>
            ) : (
              <button type="button" className="call-button leave-call" onClick={() => endCall()}>
                Leave call
              </button>
            )}
          </div>
        </header>

        {error && <p className="chat-alert">{error}</p>}
        {callError && <p className="chat-alert">{callError}</p>}

        {callStatus !== "idle" && (
          <section className="call-panel">
            <div>
              <p className="call-title">
                {callStatus === "joining" ? "Joining voice call..." : "Voice call connected"}
              </p>
              <p className="call-subtitle">
                {remoteStreams.length > 0
                  ? `${remoteStreams.length} other user${remoteStreams.length === 1 ? "" : "s"} connected`
                  : "Waiting for others to join"}
              </p>
            </div>

            <div className="call-users">
              <span>You</span>
              {callParticipants.map((participant) => (
                <span key={participant.socketId}>{participant.username}</span>
              ))}
            </div>

            {remoteStreams.map((remoteStream) => (
              <audio
                key={remoteStream.socketId}
                autoPlay
                playsInline
                ref={(audioElement) => {
                  if (audioElement) {
                    audioElement.srcObject = remoteStream.stream;
                  }
                }}
              />
            ))}
          </section>
        )}

        <div className="messages-list">
          {isMessagesLoading && <p className="empty-state">Loading messages...</p>}

          {!isMessagesLoading && messages.length === 0 && (
            <p className="empty-state">No messages yet. Start the conversation.</p>
          )}

          {!isMessagesLoading &&
            messages.map((message) => (
              <article className="message-row" key={message._id}>
                <div className="message-avatar">
                  {message.senderUsername.charAt(0).toUpperCase()}
                </div>
                <div className="message-content">
                  <div className="message-meta">
                    <strong>{message.senderUsername}</strong>
                    <span>{formatMessageTime(message.createdAt)}</span>
                  </div>
                  <p>{message.content}</p>
                </div>
              </article>
            ))}

          <div ref={messagesEndRef} />
        </div>

        <form className="message-form" onSubmit={handleSendMessage}>
          <input
            type="text"
            value={messageText}
            onChange={(event) => setMessageText(event.target.value)}
            placeholder={selectedChannel ? `Message #${selectedChannel.name}` : "Select a channel"}
            disabled={!selectedChannel}
          />
          <button type="submit" disabled={!selectedChannel || !messageText.trim()}>
            Send
          </button>
        </form>
      </section>
    </main>
  );
}

export default Chat;
